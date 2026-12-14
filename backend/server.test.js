const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const net = require("node:net");
const path = require("node:path");
const { after, before, test } = require("node:test");

const accessToken = "jr-test-token-with-at-least-thirty-two-characters";
const allowedOrigin = "https://marcoincoronato30-jpg.github.io";
let serverProcess;
let baseUrl;

before(async () => {
  const portServer = net.createServer();
  await new Promise((resolve) => portServer.listen(0, "127.0.0.1", resolve));
  const { port } = portServer.address();
  await new Promise((resolve, reject) => portServer.close((error) => error ? reject(error) : resolve()));

  serverProcess = spawn(process.execPath, [path.join(__dirname, "server.js")], {
    env: {
      ...process.env,
      HOST: "127.0.0.1",
      PORT: String(port),
      OPENAI_API_KEY: "",
      JR_ACCESS_TOKEN: accessToken,
      ALLOWED_ORIGINS: allowedOrigin
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  baseUrl = `http://127.0.0.1:${port}`;

  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("JR server did not start in time")), 5_000);
    serverProcess.once("error", reject);
    serverProcess.stdout.on("data", (chunk) => {
      if (chunk.toString().includes("JR in esecuzione")) {
        clearTimeout(timeout);
        resolve();
      }
    });
  });
});

after(async () => {
  if (!serverProcess || serverProcess.exitCode !== null) return;
  const processExited = new Promise((resolve) => serverProcess.once("exit", resolve));
  serverProcess.kill("SIGTERM");
  await processExited;
});

test("health, access-token protection, CORS, and missing OpenAI key are explicit", async () => {
  const health = await fetch(`${baseUrl}/api/health`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { ok: true, service: "jr", openAIConfigured: false });

  const denied = await fetch(`${baseUrl}/api/auth/check`, { method: "POST" });
  assert.equal(denied.status, 401);

  const connected = await fetch(`${baseUrl}/api/auth/check`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Origin: allowedOrigin
    }
  });
  assert.equal(connected.status, 200);
  assert.equal(connected.headers.get("access-control-allow-origin"), allowedOrigin);
  assert.deepEqual(await connected.json(), { ok: true, openAIConfigured: false });

  const preflight = await fetch(`${baseUrl}/api/chat`, {
    method: "OPTIONS",
    headers: {
      Origin: allowedOrigin,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "authorization,content-type"
    }
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), allowedOrigin);

  const rejectedOrigin = await fetch(`${baseUrl}/api/auth/check`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Origin: "https://untrusted.example"
    }
  });
  assert.equal(rejectedOrigin.status, 403);

  const missingKey = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ message: "Ciao" })
  });
  assert.equal(missingKey.status, 503);
  assert.match((await missingKey.json()).error, /OPENAI_API_KEY/);

  const missingTranscriptionKey = await fetch(`${baseUrl}/api/transcribe`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ audioBase64: "YXVkaW8=", mimeType: "audio/webm" })
  });
  assert.equal(missingTranscriptionKey.status, 503);
});
