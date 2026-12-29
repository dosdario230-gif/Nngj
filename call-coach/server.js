// Runs on your own computer. Keeps both API keys here, never in the web page.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { exec } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { parsePlaybook, buildSystemPrompt } from "./playbook.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.join(here, ".env");
if (existsSync(envFile)) process.loadEnvFile(envFile);
// A blank line in .env would otherwise count as a (wrong) key.
for (const key of ["ANTHROPIC_API_KEY", "ELEVENLABS_API_KEY"]) {
  process.env[key] = (process.env[key] ?? "").trim();
  if (!process.env[key]) delete process.env[key];
}

const PORT = Number(process.env.PORT ?? 4545);
const MODEL = process.env.COACH_MODEL || "claude-haiku-5-5";
const ELEVEN_URL = process.env.ELEVENLABS_BASE_URL || "https://api.elevenlabs.io";

const ownPlaybook = path.join(here, "playbook.md");
const playbookFile = existsSync(ownPlaybook) ? ownPlaybook : path.join(here, "playbook.example.md");
const playbook = parsePlaybook(await readFile(playbookFile, "utf8"));
const systemPrompt = buildSystemPrompt(playbook);
const anthropic = new Anthropic({ maxRetries: 1, timeout: 15_000 });

const files = {
  "/": ["public/index.html", "text/html; charset=utf-8"],
  "/app.js": ["public/app.js", "text/javascript; charset=utf-8"],
  "/logic.js": ["public/logic.js", "text/javascript; charset=utf-8"],
  "/style.css": ["public/style.css", "text/css; charset=utf-8"],
  "/elevenlabs.js": ["node_modules/@elevenlabs/client/dist/lib.iife.js", "text/javascript; charset=utf-8"],
};

const sendJson = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
};

async function readJson(req) {
  let raw = "";
  req.setEncoding("utf8");
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 500_000) throw new Error("Request too large");
  }
  return JSON.parse(raw || "{}");
}

// Only this computer's own page may use the keys.
function isLocal(req) {
  const allowed = [`localhost:${PORT}`, `127.0.0.1:${PORT}`];
  const origin = req.headers.origin;
  return allowed.includes(req.headers.host) && (!origin || allowed.some((h) => origin === `http://${h}`));
}

// The browser gets a one-time token for the live transcription, not the key.
async function createToken(res) {
  if (!process.env.ELEVENLABS_API_KEY) {
    return sendJson(res, 400, { error: "Add ELEVENLABS_API_KEY to the .env file, then restart." });
  }
  const reply = await fetch(`${ELEVEN_URL}/v1/single-use-token/realtime_scribe`, {
    method: "POST",
    headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY },
    signal: AbortSignal.timeout(10_000),
  });
  if (!reply.ok) {
    console.error("ElevenLabs token error", reply.status, (await reply.text()).slice(0, 500));
    const error =
      reply.status === 401 || reply.status === 403
        ? "ElevenLabs rejected the key. Check it in .env and that it has speech-to-text access."
        : `ElevenLabs could not start (error ${reply.status}).`;
    return sendJson(res, 502, { error });
  }
  const { token } = await reply.json();
  sendJson(res, 200, { token });
}

function claudeProblem(error) {
  if (error instanceof Anthropic.AuthenticationError) return "Claude rejected the key. Check ANTHROPIC_API_KEY in .env.";
  if (error instanceof Anthropic.RateLimitError) return "Claude is rate limited. Use the buttons for a moment.";
  if (error instanceof Anthropic.APIConnectionError) return "Can't reach Claude. Check your internet.";
  if (error instanceof Anthropic.APIError) return `Claude error: ${error.message}`.slice(0, 300);
  return "No Claude key found. Add ANTHROPIC_API_KEY to the .env file, then restart.";
}

async function suggest(req, res) {
  const { transcript = "", prospect = {}, forced = false } = await readJson(req);
  const content = `<prospect>
Name: ${prospect.name || "unknown"}
Company: ${prospect.company || "unknown"}
Area: ${prospect.area || "unknown"}
Notes: ${prospect.notes || "none"}
</prospect>

<transcript>
${transcript || "(nothing said yet)"}
</transcript>

${forced ? `${playbook.me} pressed the help button. Give a SAY line now, do not reply WAIT.` : "What should be said next?"}`;

  let stream;
  try {
    stream = anthropic.messages.stream({
      model: MODEL,
      max_tokens: 2000,
      output_config: { effort: "low" },
      system: [{ type: "text", text: systemPrompt, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content }],
    });
    // The page drops a request when the conversation has moved on.
    res.on("close", () => stream.abort());
    res.writeHead(200, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") res.write(event.delta.text);
    }
    const final = await stream.finalMessage();
    if (final.stop_reason === "refusal") res.write("\nERROR: No suggestion for that one. Use the buttons.");
    res.end();
  } catch (error) {
    if (res.destroyed || error instanceof Anthropic.APIUserAbortError) return;
    console.error("Claude error", error?.status ?? "", error?.message);
    if (!res.headersSent) res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
    res.end(`\nERROR: ${claudeProblem(error)}`);
  }
}

const server = http.createServer(async (req, res) => {
  try {
    if (!isLocal(req)) return sendJson(res, 403, { error: "Open this app at http://localhost:" + PORT });
    const { pathname } = new URL(req.url, "http://localhost");
    const route = `${req.method} ${pathname}`;
    if (route === "GET /api/playbook") {
      const { me, consent, stages, objections } = playbook;
      return sendJson(res, 200, { me, consent, stages, objections, sttUrl: process.env.STT_WS_URL || undefined });
    }
    if (route === "POST /api/token") return await createToken(res);
    if (route === "POST /api/suggest") return await suggest(req, res);
    if (req.method === "GET" && files[pathname]) {
      const [file, type] = files[pathname];
      const body = await readFile(path.join(here, file));
      res.writeHead(200, { "content-type": type, "cache-control": "no-cache" });
      return res.end(body);
    }
    sendJson(res, 404, { error: "Not found" });
  } catch (error) {
    console.error(error);
    if (!res.headersSent) sendJson(res, 500, { error: "Something went wrong. Check the black window for details." });
    else res.end();
  }
});

server.on("error", (error) => {
  console.error(error.code === "EADDRINUSE" ? `Already running. Open http://localhost:${PORT}` : error);
  process.exit(1);
});

server.listen(PORT, "127.0.0.1", () => {
  const url = `http://localhost:${PORT}`;
  console.log(`Call Coach is ready: ${url}`);
  console.log(`Playbook: ${path.basename(playbookFile)}. Close this window to stop.`);
  if (process.env.OPEN_BROWSER) {
    const open = { win32: "start", darwin: "open" }[process.platform] ?? "xdg-open";
    exec(`${open} ${url}`);
  }
});
