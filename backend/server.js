const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { timingSafeEqual } = require("node:crypto");

const host = process.env.HOST || "0.0.0.0";
const port = Number(process.env.PORT || 8080);
const publicDir = path.resolve(__dirname, "../public");
const maxRequestBytes = 32_000;
const allowedOrigins = new Set(
  (process.env.ALLOWED_ORIGINS || "https://marcoincoronato30-jpg.github.io")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean)
);
const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml"
};
let rateWindowStart = Date.now();
let requestsInWindow = 0;

function sendJson(response, status, value) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(value));
}

function applyCors(request, response) {
  const origin = request.headers.origin;
  if (!origin) return true;

  const forwardedProtocol = request.headers["x-forwarded-proto"]?.split(",")[0];
  const protocol = forwardedProtocol || (request.socket.encrypted ? "https" : "http");
  const sameOrigin = `${protocol}://${request.headers.host}`;
  if (origin !== sameOrigin && !allowedOrigins.has(origin)) return false;

  response.setHeader("Access-Control-Allow-Origin", origin);
  response.setHeader("Vary", "Origin");
  response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  response.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  response.setHeader("Access-Control-Max-Age", "600");
  return true;
}

function hasValidAccessToken(request) {
  const expected = process.env.JR_ACCESS_TOKEN;
  const authorization = request.headers.authorization || "";
  const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!expected || expected.length < 32 || !supplied) return false;

  const expectedBuffer = Buffer.from(expected);
  const suppliedBuffer = Buffer.from(supplied);
  return expectedBuffer.length === suppliedBuffer.length && timingSafeEqual(expectedBuffer, suppliedBuffer);
}

function allowRequest() {
  const now = Date.now();
  if (now - rateWindowStart >= 60_000) {
    rateWindowStart = now;
    requestsInWindow = 0;
  }
  requestsInWindow += 1;
  return requestsInWindow <= 20;
}

function readJson(request, limit = maxRequestBytes) {
  return new Promise((resolve, reject) => {
    let body = "";
    let tooLarge = false;
    request.on("data", (chunk) => {
      if (tooLarge) return;
      body += chunk;
      if (Buffer.byteLength(body) > limit) {
        tooLarge = true;
        request.pause();
        const error = new Error("Il file inviato supera il limite consentito.");
        error.statusCode = 413;
        reject(error);
      }
    });
    request.on("end", () => {
      if (tooLarge) return;
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error("JSON non valido."));
      }
    });
    request.on("error", reject);
  });
}

function cleanHistory(value) {
  if (!Array.isArray(value)) return [];
  return value
    .slice(-8)
    .filter((entry) =>
      entry &&
      (entry.role === "user" || entry.role === "assistant") &&
      typeof entry.content === "string"
    )
    .map((entry) => ({
      role: entry.role,
      content: entry.content.slice(0, 1_000)
    }));
}

async function requestOpenAI(message, history) {
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      "Content-Type": "application/json"
    },
    signal: AbortSignal.timeout(90_000),
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
      instructions: "Sei JR, un assistente personale che risponde in italiano. Sii chiaro e concreto. Non dichiarare di aver usato il microfono, la memoria, Spotify, il computer o altri servizi se la richiesta non è stata realmente eseguita da un modulo disponibile. Non fare diagnosi mediche o psicologiche; distingui i fatti dalle ipotesi. Non affermare di avere accesso a informazioni aggiornate se non sono fornite nella conversazione.",
      input: [
        ...cleanHistory(history),
        { role: "user", content: message }
      ],
      max_output_tokens: 600,
      store: false
    })
  });

  if (!response.ok) {
    const error = new Error("OpenAI ha rifiutato la richiesta. Controlla chiave API, modello e fatturazione.");
    error.statusCode = response.status === 429 ? 429 : 502;
    throw error;
  }

  const payload = await response.json();
  const reply = (payload.output || [])
    .flatMap((item) => item.content || [])
    .filter((item) => item.type === "output_text" && typeof item.text === "string")
    .map((item) => item.text)
    .join("\n")
    .trim();

  if (!reply) {
    const error = new Error("OpenAI non ha restituito una risposta testuale.");
    error.statusCode = 502;
    throw error;
  }
  return reply;
}

async function requestTranscription(audio, mimeType) {
  const fileExtension = {
    "audio/mp4": "mp4",
    "audio/mpeg": "mp3",
    "audio/ogg": "ogg",
    "audio/wav": "wav",
    "audio/webm": "webm"
  }[mimeType];
  if (!fileExtension) {
    const error = new Error("Formato audio non supportato dal backend.");
    error.statusCode = 415;
    throw error;
  }

  const form = new FormData();
  form.append("model", process.env.OPENAI_TRANSCRIPTION_MODEL || "gpt-4o-mini-transcribe");
  form.append("language", "it");
  form.append("file", new Blob([audio], { type: mimeType }), `jr-voice.${fileExtension}`);
  const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: form,
    signal: AbortSignal.timeout(90_000)
  });

  if (!response.ok) {
    const error = new Error("OpenAI non ha trascritto l'audio. Verifica chiave API, modello e fatturazione.");
    error.statusCode = response.status === 429 ? 429 : 502;
    throw error;
  }
  const payload = await response.json();
  if (typeof payload.text !== "string" || !payload.text.trim()) {
    const error = new Error("OpenAI non ha rilevato parole nell'audio.");
    error.statusCode = 422;
    throw error;
  }
  return payload.text.trim();
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
  const isApiRequest = url.pathname.startsWith("/api/");

  if (isApiRequest && !applyCors(request, response)) {
    sendJson(response, 403, { error: "Origine non autorizzata." });
    return;
  }
  if (isApiRequest && request.method === "OPTIONS") {
    response.writeHead(204);
    response.end();
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/health") {
    sendJson(response, 200, {
      ok: true,
      service: "jr",
      openAIConfigured: Boolean(process.env.OPENAI_API_KEY)
    });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/auth/check") {
    if (!process.env.JR_ACCESS_TOKEN || process.env.JR_ACCESS_TOKEN.length < 32) {
      sendJson(response, 503, { error: "Il token di accesso non è configurato in modo sicuro sul backend." });
      return;
    }
    if (!hasValidAccessToken(request)) {
      sendJson(response, 401, { error: "Token di accesso JR non valido." });
      return;
    }
    sendJson(response, 200, { ok: true, openAIConfigured: Boolean(process.env.OPENAI_API_KEY) });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/transcribe") {
    if (!hasValidAccessToken(request)) {
      sendJson(response, 401, { error: "Backend non collegato o token di accesso JR non valido." });
      return;
    }
    if (!allowRequest()) {
      sendJson(response, 429, { error: "Hai raggiunto il limite temporaneo di richieste. Riprova tra un minuto." });
      return;
    }
    if (!process.env.OPENAI_API_KEY) {
      sendJson(response, 503, { error: "OPENAI_API_KEY non è configurata nei segreti del backend." });
      return;
    }

    try {
      const body = await readJson(request, 12_000_000);
      if (typeof body.audioBase64 !== "string" || body.audioBase64.length > 11_000_000) {
        sendJson(response, 413, { error: "Registrazione troppo grande. Prova con un messaggio vocale più breve." });
        return;
      }
      if (!/^[A-Za-z0-9+/]*={0,2}$/.test(body.audioBase64)) {
        sendJson(response, 400, { error: "Dati audio non validi." });
        return;
      }
      const audio = Buffer.from(body.audioBase64, "base64");
      if (!audio.length || audio.length > 8_000_000) {
        sendJson(response, 413, { error: "Registrazione vuota o troppo grande." });
        return;
      }
      const mimeType = typeof body.mimeType === "string" ? body.mimeType.split(";")[0].toLowerCase() : "";
      const text = await requestTranscription(audio, mimeType);
      sendJson(response, 200, { text });
    } catch (error) {
      sendJson(response, error.statusCode || 502, {
        error: error.statusCode ? error.message : "Errore nel trascrivere l'audio. Riprova."
      });
    }
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/chat") {
    if (!hasValidAccessToken(request)) {
      sendJson(response, 401, { error: "Backend non collegato o token di accesso JR non valido." });
      return;
    }
    if (!allowRequest()) {
      sendJson(response, 429, { error: "Hai raggiunto il limite temporaneo di richieste. Riprova tra un minuto." });
      return;
    }
    if (!process.env.OPENAI_API_KEY) {
      sendJson(response, 503, { error: "OPENAI_API_KEY non è configurata nei segreti del backend." });
      return;
    }

    try {
      const body = await readJson(request);
      const message = typeof body.message === "string" ? body.message.trim() : "";
      if (!message) {
        sendJson(response, 400, { error: "Inserisci un messaggio." });
        return;
      }
      if (message.length > 8_000) {
        sendJson(response, 413, { error: "Il messaggio è troppo lungo (massimo 8.000 caratteri)." });
        return;
      }
      const reply = await requestOpenAI(message, body.history);
      sendJson(response, 200, { reply, mode: "openai" });
    } catch (error) {
      sendJson(response, error.statusCode || 502, {
        error: error.statusCode ? error.message : "Errore nel contattare OpenAI. Riprova tra poco."
      });
    }
    return;
  }

  let filePath;
  if (url.pathname === "/") {
    filePath = path.join(publicDir, "index.html");
  } else {
    filePath = path.resolve(publicDir, `.${decodeURIComponent(url.pathname)}`);
  }

  if (!filePath.startsWith(publicDir + path.sep) && filePath !== path.join(publicDir, "index.html")) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      if (error.code === "ENOENT") {
        fs.readFile(path.join(publicDir, "index.html"), (fallbackError, fallbackContent) => {
          if (fallbackError) {
            response.writeHead(404);
            response.end("Not found");
            return;
          }
          response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
          response.end(fallbackContent);
        });
        return;
      }
      response.writeHead(500);
      response.end("Server error");
      return;
    }
    response.writeHead(200, {
      "Content-Type": mimeTypes[path.extname(filePath)] || "application/octet-stream",
      "Cache-Control": "no-store"
    });
    response.end(content);
  });
});

server.listen(port, host, () => {
  console.log(`JR in esecuzione su http://${host}:${port}`);
});
