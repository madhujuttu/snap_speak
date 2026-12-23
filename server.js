import express from "express";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { createWorker } from "tesseract.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const MAX_TEXT_LENGTH = 5000;
const VOICE_CACHE_TTL_MS = 60 * 60 * 1000;
const TESSDATA_CACHE_DIR = path.join(__dirname, ".tessdata-cache");

const ALLOWED_OCR_LANGS = new Set([
  "auto",
  "eng",
  "tel",
  "tel+eng",
  "hin",
  "hin+eng",
  "tam",
  "tam+eng",
  "kan",
  "kan+eng",
  "mal",
  "mal+eng",
  "mar",
  "mar+eng",
  "ben",
  "guj",
  "pan",
  "urd",
  "spa",
  "fra",
  "deu",
  "ita",
  "por",
  "jpn",
  "kor",
  "chi_sim",
  "ara",
  "rus",
]);

const SCRIPT_TO_OCR_LANG = {
  Telugu: "tel",
  Devanagari: "hin",
  Tamil: "tam",
  Kannada: "kan",
  Malayalam: "mal",
  Bengali: "ben",
  Gujarati: "guj",
  Gurmukhi: "pan",
  Arabic: "ara",
  Japanese: "jpn",
  Hangul: "kor",
  Han: "chi_sim",
  HanS: "chi_sim",
  HanT: "chi_sim",
  Cyrillic: "rus",
  Latin: "eng",
};

const LATIN_LANG_TO_OCR = {
  es: "spa",
  fr: "fra",
  de: "deu",
  it: "ita",
  pt: "por",
};

const AUTO_FALLBACK_OCR_LANGS = ["tel", "hin", "kor", "jpn", "chi_sim", "tam", "ara"];

const LANG_NAMES = {
  en: "English",
  te: "Telugu",
  hi: "Hindi",
  ta: "Tamil",
  kn: "Kannada",
  ml: "Malayalam",
  mr: "Marathi",
  bn: "Bengali",
  gu: "Gujarati",
  pa: "Punjabi",
  ur: "Urdu",
  es: "Spanish",
  fr: "French",
  de: "German",
  it: "Italian",
  pt: "Portuguese",
  ja: "Japanese",
  ko: "Korean",
  "zh-CN": "Chinese",
  ar: "Arabic",
  ru: "Russian",
};

let cachedVoices = null;
let cachedVoicesAt = 0;

app.use(express.json({ limit: "15mb" }));
app.use(express.static(path.join(__dirname, "public")));

function escapeXml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function clampNumber(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function formatPitch(pitchHz) {
  const rounded = Math.round(clampNumber(pitchHz, -50, 50, 0));
  return rounded >= 0 ? `+${rounded}Hz` : `${rounded}Hz`;
}

function splitTextForTranslation(text, maxLen = 1400) {
  if (text.length <= maxLen) return [text];
  const chunks = [];
  let remaining = text;

  while (remaining.length > maxLen) {
    let splitIdx = remaining.lastIndexOf("\n", maxLen);
    if (splitIdx < maxLen * 0.4) {
      splitIdx = remaining.lastIndexOf(". ", maxLen);
      if (splitIdx > 0) splitIdx += 1;
    }
    if (splitIdx < maxLen * 0.4) {
      splitIdx = remaining.lastIndexOf(" ", maxLen);
    }
    if (splitIdx <= 0) {
      splitIdx = maxLen;
    }
    chunks.push(remaining.slice(0, splitIdx));
    remaining = remaining.slice(splitIdx).replace(/^[ \t]+/, "");
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

function unwrapParagraphLines(text) {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .split(/\n{2,}/)
    .map((paragraph) =>
      paragraph
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .reduce((acc, line, idx) => {
          if (idx === 0) return line;
          const prevEndedSentence = /[.!?\u0964\u0965:…]["”’')\]]?$/.test(acc);
          const isListItem = /^([-*•]|\d+[.)])\s+/.test(line);
          return prevEndedSentence || isListItem ? `${acc}\n${line}` : `${acc} ${line}`;
        }, "")
    )
    .filter(Boolean)
    .join("\n\n")
    .trim();
}

async function translateText({ text, sourceLang = "auto", targetLang }) {
  const normalizedText = unwrapParagraphLines(text);
  const chunks = splitTextForTranslation(normalizedText, 1400);
  const translatedParts = [];
  let detectedSourceLang = sourceLang;

  for (const chunk of chunks) {
    const url =
      `https://translate.googleapis.com/translate_a/single?client=gtx` +
      `&sl=${encodeURIComponent(sourceLang)}` +
      `&tl=${encodeURIComponent(targetLang)}&dt=t`;

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" },
      body: new URLSearchParams({ q: chunk }).toString(),
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      throw new Error(`Translation service returned HTTP ${response.status}`);
    }

    const data = await response.json();
    if (!Array.isArray(data?.[0])) {
      throw new Error("Unexpected response from translation service.");
    }

    if (typeof data[2] === "string" && detectedSourceLang === "auto") {
      detectedSourceLang = data[2];
    }

    const translatedChunk = data[0]
      .map((segment) => (Array.isArray(segment) ? segment[0] : ""))
      .join("");
    translatedParts.push(translatedChunk);
  }

  return {
    translatedText: translatedParts.join("\n").replace(/\n{3,}/g, "\n\n").trim(),
    detectedSourceLang,
    targetLang,
  };
}

async function getNeuralVoices() {
  const now = Date.now();
  if (cachedVoices && now - cachedVoicesAt < VOICE_CACHE_TTL_MS) {
    return cachedVoices;
  }

  const tts = new MsEdgeTTS();
  try {
    const rawVoices = await tts.getVoices();
    const cleaned = rawVoices
      .map((v) => ({
        shortName: v.ShortName,
        friendlyName: v.FriendlyName || v.ShortName,
        locale: v.Locale || "unknown",
        gender: v.Gender || "Unknown",
      }))
      .sort((a, b) => {
        const localeCmp = a.locale.localeCompare(b.locale);
        return localeCmp !== 0 ? localeCmp : a.shortName.localeCompare(b.shortName);
      });

    cachedVoices = cleaned;
    cachedVoicesAt = now;
    return cleaned;
  } finally {
    tts.close();
  }
}

function detectIndicFallbackVoice(text) {
  if (/[\u0C00-\u0C7F]/.test(text)) return "te-IN-MohanNeural";
  if (/[\u0900-\u097F]/.test(text)) return "hi-IN-MadhurNeural";
  if (/[\u0B80-\u0BFF]/.test(text)) return "ta-IN-ValluvarNeural";
  if (/[\u0C80-\u0CFF]/.test(text)) return "kn-IN-GaganNeural";
  if (/[\u0D00-\u0D7F]/.test(text)) return "ml-IN-MidhunNeural";
  if (/[\u0980-\u09FF]/.test(text)) return "bn-IN-BashkarNeural";
  if (/[\u0A80-\u0AFF]/.test(text)) return "gu-IN-NiranjanNeural";
  return null;
}

function synthesizeMp3Buffer({ text, voice, rate, pitch, volume }) {
  return new Promise(async (resolve, reject) => {
    const tts = new MsEdgeTTS({ connectionTimeoutMs: 12000, synthesisTimeoutMs: 45000 });
    let settled = false;

    const finishError = (err) => {
      if (settled) return;
      settled = true;
      tts.close();
      reject(err);
    };

    try {
      await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
      const { audioStream } = tts.toStream(escapeXml(text), { rate, pitch, volume });

      const chunks = [];
      audioStream.on("data", (chunk) => chunks.push(chunk));
      audioStream.on("error", (err) => finishError(err));
      audioStream.on("close", () => {
        if (settled) return;
        settled = true;
        tts.close();
        const buffer = Buffer.concat(chunks);
        if (buffer.length === 0) {
          const emptyErr = new Error(
            `Voice "${voice}" could not read this script (0 audio bytes returned). Make sure the selected voice matches your script's language.`
          );
          emptyErr.isEmptyAudio = true;
          reject(emptyErr);
          return;
        }
        resolve(buffer);
      });
    } catch (err) {
      finishError(err);
    }
  });
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, engine: "msedge-tts" });
});

app.get("/api/voices", async (_req, res) => {
  try {
    const voices = await getNeuralVoices();
    res.json({ voices });
  } catch (err) {
    console.error("Failed to fetch voices:", err);
    res.status(502).json({
      error: "Unable to load neural voices. Check your internet connection and try again.",
    });
  }
});

app.post("/api/translate", async (req, res) => {
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  if (!text) {
    res.status(400).json({ error: "Please paste or enter a script to translate." });
    return;
  }
  if (text.length > MAX_TEXT_LENGTH) {
    res.status(400).json({
      error: `Text is too long (${text.length} chars). Maximum is ${MAX_TEXT_LENGTH} characters.`,
    });
    return;
  }

  const targetLang = typeof req.body?.targetLang === "string" ? req.body.targetLang.trim() : "";
  if (!/^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,4})?$/.test(targetLang)) {
    res.status(400).json({ error: "Please choose a valid target language." });
    return;
  }

  const sourceLang =
    typeof req.body?.sourceLang === "string" &&
    (req.body.sourceLang === "auto" || /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,4})?$/.test(req.body.sourceLang))
      ? req.body.sourceLang
      : "auto";

  try {
    const result = await translateText({ text, sourceLang, targetLang });
    res.json(result);
  } catch (err) {
    console.error("Translation error:", err);
    res.status(502).json({
      error: err?.message || "Failed to translate script. Check your internet connection and try again.",
    });
  }
});

async function detectImageScript(imageBuffer) {
  await fs.mkdir(TESSDATA_CACHE_DIR, { recursive: true });
  const worker = await createWorker("osd", 0, {
    cachePath: TESSDATA_CACHE_DIR,
    legacyCore: true,
    legacyLang: true,
  });
  try {
    const res = await worker.detect(imageBuffer);
    return {
      script: res?.data?.script || null,
      scriptConfidence: Number(res?.data?.script_confidence) || 0,
    };
  } catch {
    return { script: null, scriptConfidence: 0 };
  } finally {
    await worker.terminate();
  }
}

async function detectTextLanguage(text) {
  if (/[\u0C00-\u0C7F]/.test(text)) return "te";
  if (/[\u0900-\u097F]/.test(text)) return "hi";
  if (/[\u0B80-\u0BFF]/.test(text)) return "ta";
  if (/[\u0C80-\u0CFF]/.test(text)) return "kn";
  if (/[\u0D00-\u0D7F]/.test(text)) return "ml";
  if (/[\u0980-\u09FF]/.test(text)) return "bn";
  if (/[\u0A80-\u0AFF]/.test(text)) return "gu";
  if (/[\u0A00-\u0A7F]/.test(text)) return "pa";
  if (/[\u0600-\u06FF]/.test(text)) return "ar";
  if (/[\u3040-\u30FF]/.test(text)) return "ja";
  if (/[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7AF]/.test(text)) return "ko";
  if (/[\u4E00-\u9FFF]/.test(text)) return "zh-CN";
  if (/[\u0400-\u04FF]/.test(text)) return "ru";

  const sample = text.slice(0, 300).trim();
  if (!sample) return "en";
  try {
    const url =
      `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=en&dt=t`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" },
      body: new URLSearchParams({ q: sample }).toString(),
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const data = await res.json();
      if (typeof data?.[2] === "string" && data[2]) {
        return data[2];
      }
    }
  } catch {
    // Fall back to English if offline or rate-limited.
  }
  return "en";
}

async function recognizeWithLang(imageBuffer, lang) {
  await fs.mkdir(TESSDATA_CACHE_DIR, { recursive: true });
  const worker = await createWorker(lang, 1, {
    cachePath: TESSDATA_CACHE_DIR,
  });
  try {
    const result = await worker.recognize(imageBuffer);
    const stripped = (result?.data?.text || "").replace(/^[¥€£©®™|•~_]+\s*/gm, "");
    const cleaned = unwrapParagraphLines(stripped).slice(0, MAX_TEXT_LENGTH);

    return {
      text: cleaned,
      confidence: Math.round(Number(result?.data?.confidence) || 0),
    };
  } finally {
    await worker.terminate();
  }
}

async function extractTextFromImage({ imageBuffer, lang }) {
  let detectedScript = null;
  let ocrLang = lang;

  if (lang === "auto") {
    const osd = await detectImageScript(imageBuffer);
    detectedScript = osd.script;
    ocrLang = (osd.script && SCRIPT_TO_OCR_LANG[osd.script]) || "eng";
  }

  let ocrResult = await recognizeWithLang(imageBuffer, ocrLang);

  // Short images (1-2 words) often cause OSD to return null and fall back to low-confidence English.
  if (lang === "auto" && (!detectedScript || ocrResult.confidence < 65) && ocrLang === "eng") {
    let bestResult = ocrResult;
    let bestLang = ocrLang;

    for (const candidate of AUTO_FALLBACK_OCR_LANGS) {
      try {
        const candidateRes = await recognizeWithLang(imageBuffer, candidate);
        if (candidateRes.text && candidateRes.confidence > bestResult.confidence) {
          bestResult = candidateRes;
          bestLang = candidate;
        }
        if (candidateRes.text && candidateRes.confidence >= 75) {
          break;
        }
      } catch {
        // Skip candidate if language pack download/inference fails.
      }
    }

    ocrResult = bestResult;
    ocrLang = bestLang;
  }

  let detectedLang = ocrResult.text ? await detectTextLanguage(ocrResult.text) : null;

  if (lang === "auto" && ocrLang === "eng" && detectedLang && LATIN_LANG_TO_OCR[detectedLang]) {
    const refinedOcrLang = LATIN_LANG_TO_OCR[detectedLang];
    const refined = await recognizeWithLang(imageBuffer, refinedOcrLang);
    if (refined.text) {
      ocrResult = refined;
      ocrLang = refinedOcrLang;
    }
  }

  return {
    text: ocrResult.text,
    confidence: ocrResult.confidence,
    lang: ocrLang,
    requestedLang: lang,
    detectedScript,
    detectedLang,
    detectedLangName: (detectedLang && LANG_NAMES[detectedLang]) || detectedLang || null,
  };
}

app.post("/api/extract-text", async (req, res) => {
  const imageBase64 = typeof req.body?.imageBase64 === "string" ? req.body.imageBase64.trim() : "";
  if (!imageBase64) {
    res.status(400).json({ error: "Please upload or paste a picture first." });
    return;
  }

  const rawLang = typeof req.body?.lang === "string" ? req.body.lang.trim() : "auto";
  const lang = ALLOWED_OCR_LANGS.has(rawLang) ? rawLang : "auto";

  try {
    const cleanBase64 = imageBase64.includes(",") ? imageBase64.split(",").pop() : imageBase64;
    const imageBuffer = Buffer.from(cleanBase64, "base64");
    if (imageBuffer.length < 64) {
      res.status(400).json({ error: "The uploaded picture is empty or invalid." });
      return;
    }

    const result = await extractTextFromImage({ imageBuffer, lang });
    if (!result.text) {
      res.status(422).json({
        error: "No readable text was found in this picture. Try a clearer crop or change the Picture Language.",
      });
      return;
    }
    res.json(result);
  } catch (err) {
    console.error("OCR extraction error:", err);
    res.status(500).json({
      error: err?.message || "Failed to extract text from the picture.",
    });
  }
});

app.post("/api/synthesize", async (req, res) => {
  const rawText = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  if (!rawText) {
    res.status(400).json({ error: "Please enter some text to generate speech." });
    return;
  }
  if (rawText.length > MAX_TEXT_LENGTH) {
    res.status(400).json({
      error: `Text is too long (${rawText.length} chars). Maximum is ${MAX_TEXT_LENGTH} characters.`,
    });
    return;
  }

  const voice =
    typeof req.body?.voice === "string" && /^[\w-]+$/.test(req.body.voice)
      ? req.body.voice
      : "en-US-AriaNeural";
  const rate = clampNumber(req.body?.rate, 0.5, 2.0, 1.0);
  const pitch = formatPitch(req.body?.pitch);
  const volume = clampNumber(req.body?.volume, 20, 100, 100);

  try {
    let mp3Buffer;
    let voiceUsed = voice;

    try {
      mp3Buffer = await synthesizeMp3Buffer({ text: rawText, voice, rate, pitch, volume });
    } catch (edgeErr) {
      const fallbackVoice = edgeErr?.isEmptyAudio ? detectIndicFallbackVoice(rawText) : null;
      if (fallbackVoice && fallbackVoice !== voice) {
        mp3Buffer = await synthesizeMp3Buffer({
          text: rawText,
          voice: fallbackVoice,
          rate,
          pitch,
          volume,
        });
        voiceUsed = `${fallbackVoice} (auto-matched)`;
      } else {
        throw edgeErr;
      }
    }

    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Content-Length", String(mp3Buffer.length));
    res.setHeader("X-Voice-Used", voiceUsed);
    res.send(mp3Buffer);
  } catch (err) {
    console.error("Synthesis error:", err);
    res.status(502).json({
      error: err?.message || "Speech synthesis failed. Please try another voice or check your connection.",
    });
  }
});

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "API endpoint not found." });
});

app.use((err, req, res, next) => {
  if (req.path.startsWith("/api")) {
    const status = err?.status || err?.statusCode || 500;
    res.status(status).json({ error: err?.message || "Unexpected server error." });
    return;
  }
  next(err);
});

app.listen(PORT, () => {
  console.log(`SnapSpeak AI running at http://localhost:${PORT}`);
});
