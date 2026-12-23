const PRESETS = {
  telugu:
    "ఒకప్పుడు ఒక చిన్న గ్రామంలో రాము అనే పేద కట్టెలు కొట్టుకునే వ్యక్తి ఉండేవాడు. నిజాయితీగా ఉండేవారికి ఎప్పుడూ మంచి జరుగుతుంది.",
  podcast:
    "Welcome back to the Future Makers Podcast. Today we are exploring how neural speech synthesis lets anyone create crystal-clear voiceovers in seconds.",
  product:
    "Introducing Studio Voice: write your script, choose from hundreds of natural voices across dozens of languages, and export ready-to-use MP3 or WAV audio.",
  story:
    "As dusk settled over the quiet harbor, the lighthouse beam swept across the dark water, guiding one last vessel safely home.",
  clear: "",
};

const els = {
  engineStatus: document.getElementById("engineStatus"),
  engineStatusText: document.getElementById("engineStatusText"),
  textInput: document.getElementById("textInput"),
  charCount: document.getElementById("charCount"),
  generateBtn: document.getElementById("generateBtn"),
  generateBtnLabel: document.getElementById("generateBtnLabel"),
  btnSpinner: document.getElementById("btnSpinner"),
  errorBanner: document.getElementById("errorBanner"),
  playerCard: document.getElementById("playerCard"),
  playerTitle: document.getElementById("playerTitle"),
  playerMeta: document.getElementById("playerMeta"),
  audioPlayer: document.getElementById("audioPlayer"),
  downloadBtn: document.getElementById("downloadBtn"),
  downloadLabel: document.getElementById("downloadLabel"),
  voiceSearch: document.getElementById("voiceSearch"),
  localeFilter: document.getElementById("localeFilter"),
  genderFilter: document.getElementById("genderFilter"),
  voiceSelect: document.getElementById("voiceSelect"),
  voiceCount: document.getElementById("voiceCount"),
  rateRange: document.getElementById("rateRange"),
  rateValue: document.getElementById("rateValue"),
  pitchRange: document.getElementById("pitchRange"),
  pitchValue: document.getElementById("pitchValue"),
  volumeRange: document.getElementById("volumeRange"),
  volumeValue: document.getElementById("volumeValue"),
  resetControlsBtn: document.getElementById("resetControlsBtn"),
  historySection: document.getElementById("historySection"),
  historyList: document.getElementById("historyList"),
  clearHistoryBtn: document.getElementById("clearHistoryBtn"),
  translateTargetSelect: document.getElementById("translateTargetSelect"),
  translateBtn: document.getElementById("translateBtn"),
  toggleTranslateBtn: document.getElementById("toggleTranslateBtn"),
  closeTranslateModuleBtn: document.getElementById("closeTranslateModuleBtn"),
  translateModulePanel: document.getElementById("translateModulePanel"),
  autoMatchVoice: document.getElementById("autoMatchVoice"),
  translateStatus: document.getElementById("translateStatus"),
  translatedInput: document.getElementById("translatedInput"),
  translatedCharCount: document.getElementById("translatedCharCount"),
  translatedLangBadge: document.getElementById("translatedLangBadge"),
  copyTranslatedBtn: document.getElementById("copyTranslatedBtn"),
  clearTranslatedBtn: document.getElementById("clearTranslatedBtn"),
  generateTranslatedBtn: document.getElementById("generateTranslatedBtn"),
  translatedSpinner: document.getElementById("translatedSpinner"),
  generateTranslatedLabel: document.getElementById("generateTranslatedLabel"),
  dictateBtn: document.getElementById("dictateBtn"),
  dictateBtnLabel: document.getElementById("dictateBtnLabel"),
  dictateLangSelect: document.getElementById("dictateLangSelect"),
  dictateStatus: document.getElementById("dictateStatus"),
  dictateInterim: document.getElementById("dictateInterim"),
  ocrFileInput: document.getElementById("ocrFileInput"),
  ocrUploadLabel: document.getElementById("ocrUploadLabel"),
  ocrLangSelect: document.getElementById("ocrLangSelect"),
  ocrAppendCheckbox: document.getElementById("ocrAppendCheckbox"),
  ocrAutoMatchCheckbox: document.getElementById("ocrAutoMatchCheckbox"),
  ocrStatus: document.getElementById("ocrStatus"),
  ocrPreviewRow: document.getElementById("ocrPreviewRow"),
  ocrPreviewImg: document.getElementById("ocrPreviewImg"),
  ocrPreviewName: document.getElementById("ocrPreviewName"),
  ocrReextractBtn: document.getElementById("ocrReextractBtn"),
  ocrClearBtn: document.getElementById("ocrClearBtn"),
};

let allVoices = [];
let speechRecognition = null;
let isDictating = false;
let currentOcrFile = null;
let currentOcrPreviewUrl = null;
let selectedFormat = "mp3";
let currentAudioUrl = null;
const historyItems = [];

function updateCharCount() {
  els.charCount.textContent = els.textInput.value.length.toLocaleString();
  els.translatedCharCount.textContent = els.translatedInput.value.length.toLocaleString();
}

function showError(message) {
  els.errorBanner.textContent = message;
  els.errorBanner.hidden = false;
}

function clearError() {
  els.errorBanner.hidden = true;
  els.errorBanner.textContent = "";
}

async function parseJsonResponse(res, fallbackError) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    if (text.trimStart().startsWith("<")) {
      throw new Error(
        `Server returned HTML instead of JSON (HTTP ${res.status}). Restart 'npm start' and refresh the page.`
      );
    }
    throw new Error(fallbackError || `Unexpected server response (HTTP ${res.status}).`);
  }
}

function setLoading(isLoading, source = "main") {
  els.generateBtn.disabled = isLoading;
  els.generateTranslatedBtn.disabled = isLoading;
  if (source === "translated") {
    els.translatedSpinner.hidden = !isLoading;
    els.generateTranslatedLabel.textContent = isLoading
      ? "Generating Translated Speech..."
      : "Generate Translated Voice";
  } else {
    els.btnSpinner.hidden = !isLoading;
    els.generateBtnLabel.textContent = isLoading ? "Generating Neural Speech..." : "Generate Main Voice";
  }
}

function updateSliderLabels() {
  els.rateValue.textContent = `${Number(els.rateRange.value).toFixed(2)}x`;
  const pitch = Number(els.pitchRange.value);
  els.pitchValue.textContent = `${pitch >= 0 ? "+" : ""}${pitch} Hz`;
  els.volumeValue.textContent = `${els.volumeRange.value}%`;
}

function populateLocaleFilter(voices) {
  const locales = [...new Set(voices.map((v) => v.locale))].sort();
  els.localeFilter.innerHTML = '<option value="all">All Languages</option>';
  for (const locale of locales) {
    const opt = document.createElement("option");
    opt.value = locale;
    opt.textContent = locale;
    els.localeFilter.appendChild(opt);
  }
}

function renderVoiceList() {
  const query = els.voiceSearch.value.trim().toLowerCase();
  const locale = els.localeFilter.value;
  const gender = els.genderFilter.value;
  const previousVoice = els.voiceSelect.value;

  const filtered = allVoices.filter((v) => {
    if (locale !== "all" && v.locale !== locale) return false;
    if (gender !== "all" && v.gender !== gender) return false;
    if (query) {
      const haystack = `${v.shortName} ${v.friendlyName} ${v.locale} ${v.gender}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });

  els.voiceCount.textContent = String(filtered.length);
  els.voiceSelect.innerHTML = "";

  for (const v of filtered) {
    const opt = document.createElement("option");
    opt.value = v.shortName;
    const cleanName = v.shortName.replace(/^[^-]+-[^-]+-/, "").replace(/Neural$/, "");
    opt.textContent = `${cleanName} (${v.locale} • ${v.gender})`;
    els.voiceSelect.appendChild(opt);
  }

  if (filtered.some((v) => v.shortName === previousVoice)) {
    els.voiceSelect.value = previousVoice;
  } else if (filtered.some((v) => v.shortName === "en-US-AriaNeural")) {
    els.voiceSelect.value = "en-US-AriaNeural";
  } else if (filtered.length > 0) {
    els.voiceSelect.selectedIndex = 0;
  }
}

async function loadVoices() {
  try {
    const res = await fetch("/api/voices");
    const data = await parseJsonResponse(res, "Failed to load voices");
    if (!res.ok) throw new Error(data.error || "Failed to load voices");

    allVoices = data.voices || [];
    populateLocaleFilter(allVoices);
    renderVoiceList();

    els.engineStatus.classList.add("ready");
    els.engineStatusText.textContent = `${allVoices.length} Neural Voices Ready`;
  } catch (err) {
    els.engineStatus.classList.add("error");
    els.engineStatusText.textContent = "Offline / Connection Error";
    showError(err.message);
  }
}

function encodeWavFromAudioBuffer(audioBuffer) {
  const numChannels = 1;
  const sampleRate = audioBuffer.sampleRate;
  const samples = audioBuffer.getChannelData(0);
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset, str) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }

  return new Blob([buffer], { type: "audio/wav" });
}

async function convertMp3BufferToWavBlob(arrayBuffer) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    return encodeWavFromAudioBuffer(decoded);
  } finally {
    await ctx.close();
  }
}

function buildFilename(voice, ext) {
  const safeVoice = voice.toLowerCase().replace(/[^a-z0-9-]+/g, "-");
  const stamp = new Date().toISOString().slice(11, 19).replaceAll(":", "");
  return `voice-${safeVoice}-${stamp}.${ext}`;
}

function renderHistory() {
  els.historySection.hidden = historyItems.length === 0;
  els.historyList.innerHTML = "";

  for (const item of historyItems) {
    const row = document.createElement("div");
    row.className = "history-item";

    const info = document.createElement("div");
    info.className = "history-info";

    const title = document.createElement("div");
    title.className = "history-voice";
    title.textContent = `${item.voice} • ${item.format.toUpperCase()} (${item.sizeKb} KB)`;

    const snippet = document.createElement("div");
    snippet.className = "history-snippet";
    snippet.textContent = item.text;

    info.append(title, snippet);

    const actions = document.createElement("div");
    actions.className = "history-actions";

    const playBtn = document.createElement("button");
    playBtn.type = "button";
    playBtn.className = "pill-btn";
    playBtn.textContent = "Play";
    playBtn.addEventListener("click", () => playClip(item));

    const dlLink = document.createElement("a");
    dlLink.className = "pill-btn";
    dlLink.href = item.url;
    dlLink.download = item.filename;
    dlLink.textContent = `Download .${item.format}`;
    dlLink.style.textDecoration = "none";

    actions.append(playBtn, dlLink);
    row.append(info, actions);
    els.historyList.appendChild(row);
  }
}

function playClip(item) {
  els.playerCard.hidden = false;
  els.playerTitle.textContent = item.voice;
  els.playerMeta.textContent = `${item.format.toUpperCase()} • ${item.sizeKb} KB • ${item.rate}x`;
  els.audioPlayer.src = item.url;
  els.downloadBtn.href = item.url;
  els.downloadBtn.download = item.filename;
  els.downloadLabel.textContent = `Download ${item.format.toUpperCase()}`;
  els.audioPlayer.play().catch(() => {});
}

async function generateSpeech(source = "main") {
  clearError();
  const inputEl = source === "translated" ? els.translatedInput : els.textInput;
  const text = inputEl.value.trim();
  if (!text) {
    showError(
      source === "translated"
        ? "Translate a script or enter text in Translated Script first."
        : "Please enter some text in Main Script before generating speech."
    );
    inputEl.focus();
    return;
  }

  const voice = els.voiceSelect.value || "en-US-AriaNeural";
  const rate = Number(els.rateRange.value);
  const pitch = Number(els.pitchRange.value);
  const volume = Number(els.volumeRange.value);

  setLoading(true, source);
  try {
    const res = await fetch("/api/synthesize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ voice, text, rate, pitch, volume }),
    });

    if (!res.ok) {
      const errData = await parseJsonResponse(res, "Failed to generate speech.");
      throw new Error(errData.error || "Failed to generate speech.");
    }

    const mp3Buffer = await res.arrayBuffer();
    const outputFormat = selectedFormat;
    const finalBlob =
      outputFormat === "wav"
        ? await convertMp3BufferToWavBlob(mp3Buffer)
        : new Blob([mp3Buffer], { type: "audio/mpeg" });

    const voiceUsed = res.headers.get("X-Voice-Used") || voice;
    const url = URL.createObjectURL(finalBlob);
    const filename = buildFilename(voiceUsed, outputFormat);
    const sizeKb = Math.max(1, Math.round(finalBlob.size / 1024));

    const clip = {
      url,
      filename,
      voice: voiceUsed,
      text,
      format: outputFormat,
      sizeKb,
      rate: rate.toFixed(2),
    };

    currentAudioUrl = url;
    historyItems.unshift(clip);
    if (historyItems.length > 10) {
      const removed = historyItems.pop();
      if (removed && removed.url !== currentAudioUrl) {
        URL.revokeObjectURL(removed.url);
      }
    }

    playClip(clip);
    renderHistory();
  } catch (err) {
    showError(err.message || "Something went wrong generating audio.");
  } finally {
    setLoading(false, source);
  }
}

function matchVoiceToLanguage(langCode) {
  const normalized = langCode.toLowerCase();
  const basePrefix = normalized.split("-")[0] + "-";
  const preferredLocale = normalized === "en" ? "en-us" : normalized;

  let match = allVoices.find((v) => v.locale.toLowerCase() === preferredLocale);
  if (!match) {
    match = allVoices.find((v) => v.locale.toLowerCase().startsWith(basePrefix));
  }
  if (!match) return;

  els.voiceSearch.value = "";
  els.localeFilter.value = match.locale;
  renderVoiceList();
  els.voiceSelect.value = match.shortName;
}

async function translateScript() {
  clearError();
  const text = els.textInput.value.trim();
  if (!text) {
    showError("Please paste or enter a script before translating.");
    els.textInput.focus();
    return;
  }

  const targetLang = els.translateTargetSelect.value;
  els.translateBtn.disabled = true;
  els.translateBtn.textContent = "Translating...";
  els.translateStatus.textContent = "";

  try {
    const res = await fetch("/api/translate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, targetLang }),
    });
    const data = await parseJsonResponse(res, "Translation failed.");
    if (!res.ok) {
      throw new Error(data.error || "Translation failed.");
    }

    els.translatedInput.value = data.translatedText;
    updateCharCount();

    const srcLabel = (data.detectedSourceLang || "auto").toUpperCase();
    const tgtLabel = targetLang.toUpperCase();
    els.translatedLangBadge.textContent = `${srcLabel} → ${tgtLabel}`;
    els.translatedLangBadge.hidden = false;
    els.translateStatus.textContent = `Translated ${srcLabel} → ${tgtLabel} (Main script preserved)`;

    if (els.autoMatchVoice.checked) {
      matchVoiceToLanguage(targetLang);
    }
  } catch (err) {
    showError(err.message || "Failed to translate script.");
  } finally {
    els.translateBtn.disabled = false;
    els.translateBtn.textContent = "Translate Now";
  }
}

function setTranslateModuleOpen(open) {
  els.translateModulePanel.hidden = !open;
  els.toggleTranslateBtn.classList.toggle("open", open);
  els.toggleTranslateBtn.setAttribute("aria-expanded", String(open));
  if (open) {
    els.translateTargetSelect.focus();
  }
}

document.querySelectorAll("[data-preset]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const key = btn.getAttribute("data-preset");
    els.textInput.value = PRESETS[key] ?? "";
    updateCharCount();
    els.textInput.focus();
  });
});

document.querySelectorAll("[data-format]").forEach((btn) => {
  btn.addEventListener("click", () => {
    selectedFormat = btn.getAttribute("data-format");
    document.querySelectorAll("[data-format]").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
  });
});

els.textInput.addEventListener("input", updateCharCount);
els.translatedInput.addEventListener("input", updateCharCount);
els.textInput.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
    e.preventDefault();
    generateSpeech("main");
  }
});
els.translatedInput.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
    e.preventDefault();
    generateSpeech("translated");
  }
});

els.voiceSearch.addEventListener("input", renderVoiceList);
els.localeFilter.addEventListener("change", renderVoiceList);
els.genderFilter.addEventListener("change", renderVoiceList);

els.rateRange.addEventListener("input", updateSliderLabels);
els.pitchRange.addEventListener("input", updateSliderLabels);
els.volumeRange.addEventListener("input", updateSliderLabels);

els.resetControlsBtn.addEventListener("click", () => {
  els.rateRange.value = "1.0";
  els.pitchRange.value = "0";
  els.volumeRange.value = "100";
  updateSliderLabels();
});

els.clearHistoryBtn.addEventListener("click", () => {
  for (const item of historyItems) {
    if (item.url !== currentAudioUrl) {
      URL.revokeObjectURL(item.url);
    }
  }
  historyItems.length = 0;
  renderHistory();
});

els.generateBtn.addEventListener("click", () => generateSpeech("main"));
els.generateTranslatedBtn.addEventListener("click", () => generateSpeech("translated"));
els.toggleTranslateBtn.addEventListener("click", () => {
  setTranslateModuleOpen(els.translateModulePanel.hidden);
});
els.closeTranslateModuleBtn.addEventListener("click", () => {
  setTranslateModuleOpen(false);
});
els.translateBtn.addEventListener("click", translateScript);
els.copyTranslatedBtn.addEventListener("click", async () => {
  const val = els.translatedInput.value.trim();
  if (!val) return;
  try {
    await navigator.clipboard.writeText(val);
    const prev = els.copyTranslatedBtn.textContent;
    els.copyTranslatedBtn.textContent = "Copied!";
    setTimeout(() => {
      els.copyTranslatedBtn.textContent = prev;
    }, 1500);
  } catch {
    els.translatedInput.select();
  }
});
els.clearTranslatedBtn.addEventListener("click", () => {
  els.translatedInput.value = "";
  els.translatedLangBadge.hidden = true;
  els.translatedLangBadge.textContent = "";
  els.translateStatus.textContent = "";
  updateCharCount();
});

const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;

function appendDictatedText(spoken) {
  const clean = spoken.trim();
  if (!clean) return;
  const current = els.textInput.value;
  const needsSpace = current.length > 0 && !/[\s\n]$/.test(current);
  const next = (current + (needsSpace ? " " : "") + clean).slice(0, 5000);
  els.textInput.value = next;
  updateCharCount();
  els.textInput.scrollTop = els.textInput.scrollHeight;
}

function setDictationUI(listening, statusMessage) {
  isDictating = listening;
  els.dictateBtn.classList.toggle("listening", listening);
  els.dictateBtnLabel.textContent = listening ? "Stop Listening" : "Voice to Text";
  if (statusMessage) {
    els.dictateStatus.textContent = statusMessage;
  }
  if (!listening) {
    els.dictateInterim.hidden = true;
    els.dictateInterim.textContent = "";
  }
}

function stopDictation() {
  isDictating = false;
  if (speechRecognition) {
    try {
      speechRecognition.stop();
    } catch {
      // Ignore stop errors if already stopped.
    }
  }
  setDictationUI(false, "Click Voice to Text to dictate into the script");
}

function startDictation() {
  clearError();
  if (!SpeechRecognitionCtor) {
    showError("Voice to Text requires Chrome, Edge, or another browser supporting Web Speech API.");
    return;
  }

  if (speechRecognition) {
    try {
      speechRecognition.abort();
    } catch {
      // Ignore abort errors.
    }
  }

  const recognition = new SpeechRecognitionCtor();
  recognition.lang = els.dictateLangSelect.value || "en-US";
  recognition.continuous = true;
  recognition.interimResults = true;

  recognition.onstart = () => {
    setDictationUI(true, `Listening (${recognition.lang})... speak into your mic`);
  };

  recognition.onresult = (event) => {
    let interimText = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      const transcript = result[0]?.transcript || "";
      if (result.isFinal) {
        appendDictatedText(transcript);
      } else {
        interimText += transcript;
      }
    }

    if (interimText.trim()) {
      els.dictateInterim.textContent = `Hearing: ${interimText.trim()}`;
      els.dictateInterim.hidden = false;
    } else {
      els.dictateInterim.hidden = true;
      els.dictateInterim.textContent = "";
    }
  };

  recognition.onerror = (event) => {
    const errCode = event.error;
    if (errCode === "aborted") return;
    if (errCode === "not-allowed" || errCode === "service-not-allowed") {
      showError("Microphone permission was blocked. Allow microphone access in your browser and try again.");
      stopDictation();
      return;
    }
    if (errCode === "audio-capture") {
      showError("No microphone was found. Connect a microphone and try again.");
      stopDictation();
      return;
    }
    if (errCode === "no-speech") {
      els.dictateStatus.textContent = "Listening... (no speech detected yet)";
      return;
    }
    showError(`Voice recognition error: ${errCode}`);
    stopDictation();
  };

  recognition.onend = () => {
    if (isDictating) {
      try {
        recognition.start();
      } catch {
        stopDictation();
      }
    } else {
      setDictationUI(false, "Click Voice to Text to dictate into the script");
    }
  };

  speechRecognition = recognition;
  try {
    isDictating = true;
    recognition.start();
  } catch (err) {
    isDictating = false;
    showError(err?.message || "Could not start voice recognition.");
  }
}

els.dictateBtn.addEventListener("click", () => {
  if (isDictating) {
    stopDictation();
  } else {
    startDictation();
  }
});

els.dictateLangSelect.addEventListener("change", () => {
  if (isDictating) {
    startDictation();
  }
});

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Failed to read picture file."));
    reader.readAsDataURL(file);
  });
}

function clearOcrPreview() {
  if (currentOcrPreviewUrl) {
    URL.revokeObjectURL(currentOcrPreviewUrl);
    currentOcrPreviewUrl = null;
  }
  currentOcrFile = null;
  els.ocrFileInput.value = "";
  els.ocrPreviewRow.hidden = true;
  els.ocrPreviewImg.removeAttribute("src");
  els.ocrPreviewName.textContent = "";
  els.ocrStatus.textContent = "Upload or paste (Ctrl+V) a picture to extract text";
}

function setOcrLoading(loading) {
  const label = els.ocrFileInput.closest(".ocr-upload-btn");
  if (label) label.classList.toggle("loading", loading);
  els.ocrUploadLabel.textContent = loading ? "Extracting..." : "Picture to Text";
  els.ocrReextractBtn.disabled = loading;
}

async function preprocessImageForOcr(file) {
  if (typeof createImageBitmap !== "function") {
    return fileToDataUrl(file);
  }
  const bitmap = await createImageBitmap(file);
  try {
    const scale = bitmap.width < 1400 ? Math.min(2, 1800 / Math.max(1, bitmap.width)) : 1;
    const width = Math.min(2600, Math.max(1, Math.round(bitmap.width * scale)));
    const height = Math.min(2600, Math.max(1, Math.round(bitmap.height * scale)));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, width, height);

    const imgData = ctx.getImageData(0, 0, width, height);
    const data = imgData.data;
    let totalLuma = 0;
    const pixelCount = data.length / 4;

    for (let i = 0; i < data.length; i += 4) {
      const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      totalLuma += luma;
    }

    const avgLuma = totalLuma / Math.max(1, pixelCount);
    const invert = avgLuma < 120;
    const contrast = 1.35;

    for (let i = 0; i < data.length; i += 4) {
      let luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (invert) luma = 255 - luma;
      const adjusted = Math.min(255, Math.max(0, (luma - 128) * contrast + 128));
      data[i] = adjusted;
      data[i + 1] = adjusted;
      data[i + 2] = adjusted;
    }

    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL("image/png");
  } finally {
    bitmap.close();
  }
}

async function runOcrExtraction(file) {
  if (!file) return;
  clearError();

  if (currentOcrPreviewUrl) {
    URL.revokeObjectURL(currentOcrPreviewUrl);
  }
  currentOcrFile = file;
  currentOcrPreviewUrl = URL.createObjectURL(file);
  els.ocrPreviewImg.src = currentOcrPreviewUrl;
  els.ocrPreviewName.textContent = `${file.name || "pasted-image.png"} (${Math.max(1, Math.round(file.size / 1024))} KB)`;
  els.ocrPreviewRow.hidden = false;

  const lang = els.ocrLangSelect.value || "auto";
  setOcrLoading(true);
  els.ocrStatus.textContent =
    lang === "auto"
      ? "Detecting picture language & extracting text..."
      : `Extracting text (${lang})... first run for a language may take a moment`;

  try {
    let imageBase64;
    try {
      imageBase64 = await preprocessImageForOcr(file);
    } catch {
      imageBase64 = await fileToDataUrl(file);
    }
    const res = await fetch("/api/extract-text", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageBase64, lang }),
    });
    const data = await parseJsonResponse(res, "Failed to extract text from picture.");
    if (!res.ok) throw new Error(data.error || "Failed to extract text from picture.");

    if (els.ocrAppendCheckbox.checked && els.textInput.value.trim()) {
      const separator = els.textInput.value.endsWith("\n") ? "" : "\n";
      els.textInput.value = (els.textInput.value + separator + data.text).slice(0, 5000);
    } else {
      els.textInput.value = data.text;
    }
    updateCharCount();
    els.textInput.focus();

    if (els.ocrAutoMatchCheckbox.checked && data.detectedLang) {
      matchVoiceToLanguage(data.detectedLang);
    }

    const langLabel = data.detectedLangName || data.detectedScript || data.lang;
    els.ocrStatus.textContent = `Detected: ${langLabel} • ${data.text.length} chars (${data.confidence}% confidence)`;
  } catch (err) {
    els.ocrStatus.textContent = "Text extraction failed";
    showError(err.message || "Failed to extract text from picture.");
  } finally {
    setOcrLoading(false);
  }
}

els.ocrFileInput.addEventListener("change", () => {
  const file = els.ocrFileInput.files?.[0];
  if (file) runOcrExtraction(file);
});

els.ocrReextractBtn.addEventListener("click", () => {
  if (currentOcrFile) runOcrExtraction(currentOcrFile);
});

els.ocrClearBtn.addEventListener("click", clearOcrPreview);

els.textInput.addEventListener("paste", (e) => {
  const items = e.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) {
        e.preventDefault();
        runOcrExtraction(file);
        return;
      }
    }
  }
});

updateCharCount();
updateSliderLabels();
loadVoices();
