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

async function getAIReply(message) {
  const response = await fetch(new URL("./api/chat", document.baseURI), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message })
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
      try {
        reply = await getAIReply(message);
      } catch {
        reply = "Non riesco a interpretare questa richiesta: il modello AI generativo non è configurato. Il core locale riconosce alcuni comandi; scrivi “aiuto” per consultarli.";
      }
    }
    addMessage(reply);
    if (speakReply) speakText(reply);
  } catch (error) {
    addMessage(`Si è verificato un errore: ${error.message}`);
  } finally {
    $("#coreStatus").textContent = "IN ATTESA";
  }
}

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

function setListening(listening) {
  $("#core").classList.toggle("listening", listening);
  $("#listenLabel").textContent = listening ? "ASCOLTO ATTIVO · TOCCA PER FERMARE" : "PARLA CON JR";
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

$("#listenButton").addEventListener("click", () => {
  if (recognition) {
    recognition.stop();
    return;
  }
  if (!SpeechRecognition) {
    addMessage("Il riconoscimento vocale non è supportato da questo browser. Prova Chrome o Edge aggiornato, oppure scrivi il messaggio.");
    $("#voiceStatus").textContent = "Questo browser non espone il riconoscimento vocale.";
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
