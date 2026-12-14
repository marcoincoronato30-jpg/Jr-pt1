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

function demoReply(message) {
  const normalized = message.toLowerCase();
  if (normalized.includes("musica") || normalized.includes("spotify")) {
    return "La sezione Musica è attiva in modalità demo. Il collegamento Spotify ufficiale verrà aggiunto in una fase successiva.";
  }
  if (normalized.includes("memoria") || normalized.includes("ricorda")) {
    return "La memoria demo usa lo spazio locale del browser. Puoi consultarla, modificarla ed eliminarla dalla sezione Memoria.";
  }
  if (normalized.includes("ciao") || normalized.includes("buongiorno")) {
    return "Buongiorno. Sono JR, il tuo assistente personale di prova.";
  }
  return "Richiesta ricevuta in modalità demo. Sono pronto a convogliare questa richiesta verso un modulo reale in una fase successiva.";
}

$("#chatForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const input = $("#chatInput");
  const message = input.value.trim();
  if (!message) return;
  addMessage(message, "user");
  input.value = "";
  $("#coreStatus").textContent = "Elaborazione";
  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message })
    });
    if (!response.ok) throw new Error("API non disponibile");
    const data = await response.json();
    addMessage(data.reply);
  } catch (error) {
    addMessage(demoReply(message));
  } finally {
    $("#coreStatus").textContent = "Pronto";
  }
});

$("#listenButton").addEventListener("click", () => {
  const listening = $("#core").classList.toggle("listening");
  $("#listenLabel").textContent = listening ? "Ascolto demo attivo" : "Attiva ascolto demo";
  $("#listenButton").setAttribute("aria-pressed", String(listening));
  $("#coreStatus").textContent = listening ? "ASCOLTO DEMO" : "IN ATTESA";
  $("#statusText").textContent = listening ? "ASCOLTO DEMO" : "JR ONLINE";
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

const tracks = ["Cinematic Protocol", "Neon Horizon", "Arc Reactor"];
let trackIndex = 0;
let playing = false;

function updateTrack() {
  $("#trackName").textContent = tracks[trackIndex];
}

$("#playTrack").addEventListener("click", () => {
  playing = !playing;
  $("#playTrack").textContent = playing ? "Ⅱ" : "▶";
});
$("#previousTrack").addEventListener("click", () => {
  trackIndex = (trackIndex - 1 + tracks.length) % tracks.length;
  updateTrack();
});
$("#nextTrack").addEventListener("click", () => {
  trackIndex = (trackIndex + 1) % tracks.length;
  updateTrack();
});

renderMemory();
fetch("/api/health")
  .then((response) => response.json())
  .then((data) => {
    if (data.ok) $("#statusText").textContent = "SYSTEM ONLINE";
  })
  .catch(() => $("#statusText").textContent = "JR DEMO");
