const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const host = process.env.HOST || "0.0.0.0";
const port = Number(process.env.PORT || 8080);
const publicDir = path.resolve(__dirname, "../public");

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml"
};

function sendJson(response, status, value) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(value));
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        reject(new Error("Request too large"));
        request.destroy();
      }
    });
    request.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
  });
}

function demoReply(message) {
  const normalized = message.toLowerCase();
  if (normalized.includes("musica") || normalized.includes("spotify")) {
    return "La sezione Musica e attiva in modalita demo. Per Spotify sara necessario completare un collegamento OAuth ufficiale.";
  }
  if (normalized.includes("memoria") || normalized.includes("ricorda")) {
    return "La memoria demo usa lo spazio locale del browser. Puoi consultarla, modificarla ed eliminarla dalla sezione Memoria.";
  }
  if (normalized.includes("ciao") || normalized.includes("buongiorno")) {
    return "Buongiorno. Sono JR, il tuo assistente personale di prova.";
  }
  return "Richiesta ricevuta in modalità demo. Sono pronto a convogliare questa richiesta verso un modulo reale in una fase successiva.";
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);

  if (request.method === "GET" && url.pathname === "/api/health") {
    sendJson(response, 200, { ok: true, mode: "demo", modules: ["core", "memory", "voice", "music"] });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/chat") {
    try {
      const body = await readJson(request);
      const message = typeof body.message === "string" ? body.message.trim() : "";
      if (!message) {
        sendJson(response, 400, { error: "Inserisci un messaggio." });
        return;
      }
      sendJson(response, 200, { reply: demoReply(message), mode: "demo" });
    } catch (error) {
      sendJson(response, 400, { error: error.message });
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
