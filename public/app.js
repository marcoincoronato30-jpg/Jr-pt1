const $ = (selector) => document.querySelector(selector);

document.querySelectorAll(".nav-item, .brand").forEach((button) => {
  button.addEventListener("click", () => {
    const viewName = button.dataset.view;
    if (!viewName) return;
    document.querySelectorAll(".view").forEach((view) => view.classList.remove("active"));
    document.querySelectorAll(".nav-item").forEach((item) => item.classList.remove("active"));
    document.querySelector(`.nav-item[data-view="${viewName}"]`)?.classList.add("active");
    $(`#${viewName}View`)?.classList.add("active");
    $("#viewTitle").textContent = {
      console: "J.A.R.V.E.I.S.",
      memory: "Memoria",
      music: "Musica",
      settings: "Sistema"
    }[viewName];
  });
});

function addMessage(text, type = "jr") {
  const message = document.createElement("article");
  message.className = `message ${type}`;
  message.innerHTML = `<div class="message-mark">${type === "user" ? "TU" : "JR"}</div><p></p>`;
  message.querySelector("p").textContent = text;
  $("#messages").appendChild(message);
  $("#messages").scrollTop = $("#messages").scrollHeight;
}

function localCoreReply(message) {
  const normalized = message
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

  if (/^(ciao|salve|ehi|buongiorno|buonasera)\b/.test(normalized)) {
    return "Ciao, sono JR. Ti ascolto: posso gestire alcuni comandi locali e conservare i ricordi che mi chiedi di salvare.";
  }
  if (/\b(che ore sono|ora esatta|dimmi l.?ora)\b/.test(normalized)) {
    return `Sono le ${new Intl.DateTimeFormat("it-IT", { hour: "2-digit", minute: "2-digit" }).format(new Date())}.`;
  }
  if (/\b(che giorno e|data di oggi|che data e)\b/.test(normalized)) {
    return `Oggi è ${new Intl.DateTimeFormat("it-IT", { dateStyle: "full" }).format(new Date())}.`;
  }
  if (/\b(aiuto|cosa sai fare|cosa puoi fare|comandi disponibili)\b/.test(normalized)) {
    return "Posso salutarti, dirti ora e data, avviare o fermare la musica demo, cambiare traccia e salvare o rileggere i ricordi in questo browser. Per richieste libere serve ancora collegare un modello AI.";
  }
  if (/\b(ferma|blocca|pausa|spegni|metti in pausa)\b.*\b(musica|brano|traccia)\b|\b(ferma la musica|pausa musica|stop musica)\b/.test(normalized)) {
    stopMusic();
    return "Ho messo in pausa la musica demo.";
  }
  if (/\b(prossima|successiva|cambia brano|salta brano)\b/.test(normalized)) {
    changeTrack(1);
    return `Traccia selezionata: ${tracks[trackIndex].title}.`;
  }
  if (/\b(precedente|brano prima|traccia prima)\b/.test(normalized)) {
    changeTrack(-1);
    return `Traccia selezionata: ${tracks[trackIndex].title}.`;
  }
  if (/\b(riproduci|avvia|suona|metti)\b.*\b(musica|brano|traccia)\b|\b(avvia musica|riproduci musica|suona musica)\b/.test(normalized)) {
    startMusic().catch((error) => addMessage(`Non riesco ad avviare l'audio: ${error.message}`));
    return "Avvio la musica demo originale generata da JR Synth.";
  }

  const rememberMatch = normalized.match(/^(?:jr[:,]?\s*)?(?:ricordati|ricorda)(?:\s+che)?\s+(.+)$/);
  if (rememberMatch?.[1]) {
    const text = message.replace(/^(?:jr[:,]?\s*)?(?:ricordati|ricorda)(?:\s+che)?\s+/i, "").trim();
    const items = loadMemory();
    items.unshift({ category: "personale", text, createdAt: new Date().toISOString() });
    saveMemory(items);
    return "L'ho salvato nella memoria personale di questo browser. Puoi rivederlo o cancellarlo dalla sezione Memoria.";
  }
  if (/\b(cosa ricordi|cosa sai di me|mostra i ricordi|leggi la memoria)\b/.test(normalized)) {
    const items = loadMemory();
    return items.length
      ? `Nel browser ci sono ${items.length} ricordi. Apri la sezione Memoria per consultarli: ${items.slice(0, 3).map((item) => item.text).join("; ")}`
      : "Non hai ancora salvato ricordi in questo browser.";
  }
  return null;
}

const conversationHistory = [];
const backendUrlKey = "jr-backend-url";
const backendTokenKey = "jr-backend-token";
const savedBackendUrl = localStorage.getItem(backendUrlKey) || "";
const backendUrlInput = $("#backendUrl");
const backendTokenInput = $("#backendToken");
const aiConsentInput = $("#aiConsent");
const aiConnectionStatus = $("#aiConnectionStatus");
backendUrlInput.value = savedBackendUrl;
aiConsentInput.checked = localStorage.getItem("jr-ai-consent") === "true";
if (savedBackendUrl) {
  aiConnectionStatus.textContent = "URL backend salvato; inserisci il token temporaneo e verifica il collegamento.";
}

aiConsentInput.addEventListener("change", () => {
  localStorage.setItem("jr-ai-consent", String(aiConsentInput.checked));
});

function getChatEndpoint() {
  const configuredOrigin = backendUrlInput.value.trim() || savedBackendUrl;
  if (!configuredOrigin) return new URL("./api/chat", document.baseURI);
  const backend = new URL(configuredOrigin);
  if (backend.protocol !== "https:" && backend.hostname !== "localhost" && backend.hostname !== "127.0.0.1") {
    throw new Error("Il backend deve usare HTTPS.");
  }
  return new URL("/api/chat", backend.origin);
}

function getAccessHeaders(includeJson = true) {
  const headers = {};
  const accessToken = sessionStorage.getItem(backendTokenKey) || "";
  if (includeJson) headers["Content-Type"] = "application/json";
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  return headers;
}

async function getAIReply(message, history) {
  const response = await fetch(getChatEndpoint(), {
    method: "POST",
    headers: getAccessHeaders(),
    body: JSON.stringify({ message, history })
  });
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) throw new Error("Backend AI non disponibile");
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Modello AI non configurato");
  if (typeof data.reply !== "string" || !data.reply.trim()) throw new Error("Risposta AI vuota");
  return data.reply;
}

async function submitChatMessage(message, speakReply = false) {
  if (!message) return;
  addMessage(message, "user");
  $("#coreStatus").textContent = "ELABORAZIONE";
  try {
    let reply = localCoreReply(message);
    if (!reply) {
      if (!aiConsentInput.checked) {
        reply = "Per interpretare richieste libere con OpenAI, collega il backend nella sezione Sistema e attiva il consenso all'invio dei messaggi.";
      } else {
        try {
          reply = await getAIReply(message, conversationHistory.slice(-10));
        } catch (error) {
          reply = `OpenAI non è raggiungibile: ${error.message}`;
        }
      }
    }
    conversationHistory.push({ role: "user", content: message }, { role: "assistant", content: reply });
    if (conversationHistory.length > 20) conversationHistory.splice(0, conversationHistory.length - 20);
    addMessage(reply);
    if (speakReply) speakText(reply);
  } catch (error) {
    addMessage(`Si è verificato un errore: ${error.message}`);
  } finally {
    $("#coreStatus").textContent = "IN ATTESA";
  }
}

$("#connectAI").addEventListener("click", async () => {
  const token = backendTokenInput.value.trim();
  const configuredOrigin = backendUrlInput.value.trim();
  if (!token) {
    aiConnectionStatus.textContent = "Inserisci il token di accesso creato sul backend Render.";
    return;
  }

  try {
    const backendUrl = configuredOrigin ? new URL(configuredOrigin) : new URL(document.baseURI);
    if (backendUrl.protocol !== "https:" && backendUrl.hostname !== "localhost" && backendUrl.hostname !== "127.0.0.1") {
      throw new Error("Il backend deve usare HTTPS.");
    }
    aiConnectionStatus.textContent = "Verifico il backend...";
    const response = await fetch(new URL("/api/auth/check", backendUrl.origin), {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({})
    });
    if (!(response.headers.get("content-type") || "").includes("application/json")) {
      throw new Error("Il backend JR non risponde a questo indirizzo.");
    }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Verifica del token non riuscita.");

    sessionStorage.setItem(backendTokenKey, token);
    if (configuredOrigin) {
      localStorage.setItem(backendUrlKey, backendUrl.origin);
      backendUrlInput.value = backendUrl.origin;
    } else {
      localStorage.removeItem(backendUrlKey);
    }
    $("#aiStatus").textContent = data.openAIConfigured
      ? "Backend collegato; richieste libere inviate a OpenAI solo con consenso."
      : "Backend raggiungibile ma la chiave OpenAI manca nei segreti Render.";
    $("#aiBadge").textContent = data.openAIConfigured ? "OPENAI PRONTO" : "CHIAVE MANCANTE";
    aiConnectionStatus.textContent = data.openAIConfigured
      ? "Backend collegato. Attiva il consenso per usare OpenAI."
      : "Token valido, ma il backend non ha ancora OPENAI_API_KEY.";
    backendTokenInput.value = "";
  } catch (error) {
    sessionStorage.removeItem(backendTokenKey);
    aiConnectionStatus.textContent = error.message || "Non riesco a verificare il backend.";
  }
});

$("#chatForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = $("#chatInput");
  const message = input.value.trim();
  input.value = "";
  submitChatMessage(message);
});

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition;
let voiceTranscriptReceived = false;
let recorder;
let recorderStream;
let recordingTimeout;
let isTranscribingVoice = false;

function setListening(listening, activeLabel = "ASCOLTO ATTIVO · TOCCA PER FERMARE") {
  $("#core").classList.toggle("listening", listening);
  $("#listenLabel").textContent = listening ? activeLabel : "PARLA CON JR";
  $("#listenButton").setAttribute("aria-pressed", String(listening));
  $("#listenButton").setAttribute("aria-label", listening ? "Interrompi ascolto" : "Avvia riconoscimento vocale");
  $("#coreStatus").textContent = listening ? "TI ASCOLTO" : "IN ATTESA";
  $("#statusText").textContent = listening ? "MICROFONO ATTIVO" : "SYSTEM ONLINE";
  $("#voiceStatus").textContent = listening
    ? "Microfono attivo per questa richiesta; non resta in ascolto dopo la risposta."
    : "Si attiva solo quando premi Parla con JR";
}

function speakText(text) {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "it-IT";
  window.speechSynthesis.speak(utterance);
}

async function transcribeRecording(blob) {
  if (blob.size > 8_000_000) {
    addMessage("La registrazione è troppo grande. Prova con un messaggio vocale più breve.");
    return;
  }
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Non riesco a leggere la registrazione."));
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });
  const audioBase64 = dataUrl.split(",")[1];
  if (!audioBase64) throw new Error("Registrazione audio non valida.");

  $("#coreStatus").textContent = "TRASCRIZIONE";
  const endpoint = getChatEndpoint();
  const response = await fetch(new URL("/api/transcribe", endpoint.origin), {
    method: "POST",
    headers: getAccessHeaders(),
    body: JSON.stringify({ audioBase64, mimeType: blob.type })
  });
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) throw new Error("Backend vocale non disponibile.");
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Trascrizione non riuscita.");
  if (typeof data.text !== "string" || !data.text.trim()) throw new Error("Non ho riconosciuto parole nella registrazione.");
  await submitChatMessage(data.text.trim(), true);
}

async function startServerRecording() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    addMessage("Questo browser non supporta la registrazione vocale. Usa un browser aggiornato o scrivi il messaggio.");
    return;
  }
  if (!aiConsentInput.checked || !sessionStorage.getItem(backendTokenKey)) {
    addMessage("Su questo browser il riconoscimento vocale richiede il backend OpenAI. Collega JR e attiva il consenso nella sezione Sistema.");
    return;
  }

  recorderStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mimeType = typeof MediaRecorder.isTypeSupported === "function"
    ? ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg"].find((type) => MediaRecorder.isTypeSupported(type))
    : undefined;
  recorder = mimeType ? new MediaRecorder(recorderStream, { mimeType }) : new MediaRecorder(recorderStream);
  const chunks = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data);
  };
  recorder.onstart = () => {
    setListening(true, "REGISTRO · TOCCA PER FERMARE");
    recordingTimeout = window.setTimeout(() => {
      if (recorder?.state === "recording") recorder.stop();
    }, 30_000);
  };
  recorder.onerror = (event) => {
    addMessage(`Errore di registrazione: ${event.error?.message || "microfono non disponibile"}.`);
  };
  recorder.onstop = async () => {
    window.clearTimeout(recordingTimeout);
    const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
    recorder = null;
    recorderStream?.getTracks().forEach((track) => track.stop());
    recorderStream = null;
    setListening(false);
    isTranscribingVoice = true;
    $("#listenButton").disabled = true;
    try {
      await transcribeRecording(blob);
    } catch (error) {
      addMessage(`Non riesco a trascrivere la voce: ${error.message}`);
    } finally {
      isTranscribingVoice = false;
      $("#listenButton").disabled = false;
      $("#coreStatus").textContent = "IN ATTESA";
    }
  };
  recorder.start(250);
}

$("#listenButton").addEventListener("click", () => {
  if (isTranscribingVoice) return;
  if (recorder?.state === "recording") {
    recorder.stop();
    return;
  }
  if (recognition) {
    recognition.stop();
    return;
  }
  if (!SpeechRecognition) {
    startServerRecording().catch((error) => {
      recorderStream?.getTracks().forEach((track) => track.stop());
      recorderStream = null;
      addMessage(`Non riesco ad avviare il microfono: ${error.message}`);
    });
    return;
  }

  recognition = new SpeechRecognition();
  recognition.lang = "it-IT";
  recognition.continuous = false;
  recognition.interimResults = true;
  voiceTranscriptReceived = false;
  recognition.onstart = () => setListening(true);
  recognition.onresult = (event) => {
    const transcript = Array.from(event.results, (result) => result[0].transcript).join(" ").trim();
    $("#chatInput").value = transcript;
    const lastResult = event.results[event.results.length - 1];
    if (lastResult?.isFinal && transcript && !voiceTranscriptReceived) {
      voiceTranscriptReceived = true;
      $("#chatInput").value = "";
      submitChatMessage(transcript, true);
    }
  };
  recognition.onerror = (event) => {
    const errors = {
      "not-allowed": "Il browser ha negato il permesso del microfono. Consenti l'accesso dalle impostazioni del sito.",
      "service-not-allowed": "Il browser non consente il servizio di riconoscimento vocale.",
      "no-speech": "Non ho sentito parole. Tocca il microfono e riprova.",
      network: "Il servizio vocale non è raggiungibile. Controlla la connessione."
    };
    addMessage(errors[event.error] || `Errore del microfono: ${event.error}.`);
  };
  recognition.onend = () => {
    recognition = null;
    setListening(false);
    if (!voiceTranscriptReceived) $("#chatInput").value = "";
  };
  try {
    recognition.start();
  } catch (error) {
    recognition = null;
    setListening(false);
    addMessage(`Non riesco ad avviare il microfono: ${error.message}`);
  }
});

const memoryKey = "jr-memory";

function loadMemory() {
  try {
    return JSON.parse(localStorage.getItem(memoryKey) || "[]");
  } catch {
    return [];
  }
}

function saveMemory(items) {
  localStorage.setItem(memoryKey, JSON.stringify(items));
  renderMemory();
}

function renderMemory() {
  const items = loadMemory();
  const list = $("#memoryList");
  if (!items.length) {
    list.innerHTML = '<p class="empty">Nessun ricordo salvato.</p>';
    return;
  }
  list.innerHTML = items.map((item, index) =>
    `<article class="memory-item"><span>${item.category}</span><p></p><button data-index="${index}">Elimina</button></article>`
  ).join("");
  list.querySelectorAll(".memory-item").forEach((item, index) => {
    item.querySelector("p").textContent = items[index].text;
  });
  list.querySelectorAll("button").forEach((button) => {
    button.addEventListener("click", () => {
      const next = loadMemory();
      next.splice(Number(button.dataset.index), 1);
      saveMemory(next);
    });
  });
}

$("#memoryForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const text = $("#memoryText").value.trim();
  if (!text) return;
  const items = loadMemory();
  items.unshift({ category: $("#memoryCategory").value, text, createdAt: new Date().toISOString() });
  saveMemory(items);
  $("#memoryText").value = "";
});

$("#clearMemory").addEventListener("click", () => saveMemory([]));

const tracks = [
  {
    title: "Cinematic Protocol · JR Synth",
    chords: [[110, 164.81, 220, 329.63], [87.31, 130.81, 174.61, 261.63], [98, 146.83, 196, 293.66], [73.42, 110, 146.83, 220]]
  },
  {
    title: "Neon Horizon · JR Synth",
    chords: [[130.81, 196, 261.63, 392], [98, 146.83, 196, 293.66], [110, 164.81, 220, 329.63], [87.31, 130.81, 174.61, 261.63]]
  },
  {
    title: "Arc Reactor · JR Synth",
    chords: [[98, 146.83, 196, 293.66], [123.47, 185, 246.94, 370], [110, 164.81, 220, 329.63], [82.41, 123.47, 164.81, 246.94]]
  }
];
let trackIndex = 0;
let playing = false;
let audioContext;
let masterGain;
let musicTimer;
let chordIndex = 0;
const activeOscillators = new Set();

function updateTrack() {
  $("#trackName").textContent = tracks[trackIndex].title;
}

function scheduleChord() {
  if (!playing || !audioContext || !masterGain) return;
  const now = audioContext.currentTime;
  const notes = tracks[trackIndex].chords[chordIndex % tracks[trackIndex].chords.length];
  notes.forEach((frequency, index) => {
    const oscillator = audioContext.createOscillator();
    const envelope = audioContext.createGain();
    oscillator.type = index === 0 ? "triangle" : "sine";
    oscillator.frequency.setValueAtTime(frequency, now);
    envelope.gain.setValueAtTime(0.001, now);
    envelope.gain.exponentialRampToValueAtTime(index === 0 ? 0.035 : 0.018, now + 0.45);
    envelope.gain.exponentialRampToValueAtTime(0.001, now + 2.8);
    oscillator.connect(envelope);
    envelope.connect(masterGain);
    activeOscillators.add(oscillator);
    oscillator.addEventListener("ended", () => activeOscillators.delete(oscillator), { once: true });
    oscillator.start(now);
    oscillator.stop(now + 2.85);
  });
  chordIndex += 1;
  musicTimer = window.setTimeout(scheduleChord, 2400);
}

async function startMusic() {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) throw new Error("Audio Web non supportato da questo browser.");
  if (!audioContext) {
    audioContext = new AudioContext();
    masterGain = audioContext.createGain();
    masterGain.gain.value = 0;
    masterGain.connect(audioContext.destination);
  }
  await audioContext.resume();
  window.clearTimeout(musicTimer);
  playing = true;
  chordIndex = 0;
  masterGain.gain.cancelScheduledValues(audioContext.currentTime);
  masterGain.gain.setTargetAtTime(0.7, audioContext.currentTime, 0.2);
  $("#playTrack").textContent = "Ⅱ";
  $("#playTrack").setAttribute("aria-label", "Metti in pausa");
  scheduleChord();
}

function stopMusic() {
  window.clearTimeout(musicTimer);
  playing = false;
  if (audioContext && masterGain) {
    masterGain.gain.cancelScheduledValues(audioContext.currentTime);
    masterGain.gain.setTargetAtTime(0.0001, audioContext.currentTime, 0.08);
    for (const oscillator of activeOscillators) {
      oscillator.stop(audioContext.currentTime + 0.12);
    }
  }
  $("#playTrack").textContent = "▶";
  $("#playTrack").setAttribute("aria-label", "Riproduci demo audio");
}

function changeTrack(direction) {
  trackIndex = (trackIndex + direction + tracks.length) % tracks.length;
  updateTrack();
  if (playing) {
    window.clearTimeout(musicTimer);
    if (masterGain && audioContext) {
      masterGain.gain.cancelScheduledValues(audioContext.currentTime);
      masterGain.gain.setTargetAtTime(0.0001, audioContext.currentTime, 0.04);
      for (const oscillator of activeOscillators) {
        oscillator.stop(audioContext.currentTime + 0.08);
      }
    }
    window.setTimeout(() => {
      if (!playing || !masterGain || !audioContext) return;
      masterGain.gain.setTargetAtTime(0.7, audioContext.currentTime, 0.2);
      chordIndex = 0;
      scheduleChord();
    }, 140);
  }
}

$("#playTrack").addEventListener("click", () => {
  if (playing) stopMusic();
  else startMusic().catch((error) => addMessage(`Non riesco ad avviare l'audio: ${error.message}`));
});
$("#previousTrack").addEventListener("click", () => changeTrack(-1));
$("#nextTrack").addEventListener("click", () => changeTrack(1));

renderMemory();
$("#statusText").textContent = "SYSTEM ONLINE";

let installPrompt;
const installButton = $("#installButton");
const installHint = $("#installHint");

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event;
});

installButton.addEventListener("click", async () => {
  if (window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone) {
    installHint.textContent = "JR è già installato su questo dispositivo.";
    return;
  }
  if (installPrompt) {
    installPrompt.prompt();
    const result = await installPrompt.userChoice;
    installHint.textContent = result.outcome === "accepted" ? "Installazione avviata." : "Installazione annullata.";
    installPrompt = null;
    return;
  }
  installHint.textContent = /iPad|iPhone|iPod/.test(navigator.userAgent)
    ? "Apri Condividi in Safari, poi scegli Aggiungi alla schermata Home."
    : "Apri il menu del browser e scegli Installa app o Aggiungi alla schermata Home.";
});

if ("serviceWorker" in navigator && window.isSecureContext) {
  navigator.serviceWorker.register("./sw.js").catch((error) => {
    console.error("JR: registrazione offline non riuscita", error);
  });
}
