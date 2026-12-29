import { fill, splitBySpeaker, speakerLabel, formatTranscript, parseSuggestion, Voices } from "./logic.js";

const { Scribe, RealtimeEvents, CommitStrategy } = window.ElevenLabsClient;
const $ = (id) => document.getElementById(id);
const book = await (await fetch("/api/playbook")).json();

// The newer model can tell voices apart. If the account can't use it, the older one takes over.
const MODELS = [
  { modelId: "scribe_v3_live", diarize: true },
  { modelId: "scribe_v2_realtime" },
];
// Problems another model or another try won't fix.
const FATAL = ["auth_error", "quota_exceeded", "unaccepted_terms"];

let lines = [];          // { id, segment, speaker, text }
let voices = new Voices();
let onCall = false;
let connection = null;
let modelIndex = 0;
let retries = 0;
let request = null;      // the suggestion being fetched
let partial = "";
const waitingForSpeaker = new Map();

const prospect = () => Object.fromEntries(new FormData($("prospect")));
const personalise = (text) => fill(text, { ...prospect(), me: book.me });

function show({ source, say, tip = "", notes = [], error = false }) {
  $("source").textContent = source;
  $("say").textContent = say;
  $("say").classList.toggle("error", error);
  $("tip").textContent = tip;
  $("notes").replaceChildren(...notes.map((n) => Object.assign(document.createElement("li"), { textContent: n })));
}

function setStatus(text, live = false) {
  $("status").textContent = text;
  $("status").classList.toggle("live", live);
}

function addButtons(id, cards, source) {
  $(id).replaceChildren(...cards.map((card) => {
    const button = Object.assign(document.createElement("button"), { type: "button", textContent: card.title });
    button.onclick = () => {
      request?.abort();
      show({ source: `${source}: ${card.title}`, say: personalise(card.say), notes: card.notes.map(personalise) });
      button.blur(); // so Space keeps meaning "suggest a line"
    };
    return button;
  }));
}

function renderTranscript() {
  $("lines").replaceChildren(...lines.map((line) => {
    const p = document.createElement("p");
    const role = voices.role(line.speaker);
    p.className = role;
    const who = Object.assign(document.createElement("button"), {
      type: "button", className: "who", textContent: speakerLabel(role, book.me), disabled: !line.speaker,
      title: "Wrong person? Click to fix",
    });
    who.onclick = () => {
      voices.correct(line.speaker, lines.map((l) => l.speaker));
      renderTranscript();
      if (onCall && voices.role(lines.at(-1).speaker) !== "you") suggest();
    };
    p.append(who, line.text);
    return p;
  }));
  $("partial").textContent = partial;
  $("lines").scrollTop = $("lines").scrollHeight;
  $("fix").hidden = !lines.some((l) => l.speaker);
  $("copy").hidden = !lines.length;
}

// ---- Suggestions ----

async function suggest(forced = false) {
  request?.abort();
  const mine = (request = new AbortController());
  let transcript = formatTranscript(lines, voices, book.me);
  if (forced && partial) transcript += `\nUnknown: ${partial}`;
  if (forced) $("source").textContent = "Thinking...";
  try {
    const res = await fetch("/api/suggest", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ transcript, prospect: prospect(), forced }),
      signal: mine.signal,
    });
    if (!res.ok) throw new Error((await res.json()).error);
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let raw = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (mine.signal.aborted) return;
      raw += value ?? "";
      const { kind, say, tip } = parseSuggestion(raw);
      if (kind === "say") show({ source: "Say this", say, tip });
      if (kind === "error" && done) show({ source: "Problem", say, error: true });
      if (done) {
        if (forced && (kind === "wait" || kind === "pending")) $("source").textContent = "Let them keep talking";
        return;
      }
    }
  } catch (error) {
    if (error.name !== "AbortError") show({ source: "Problem", say: error.message || "No suggestion. Use the buttons.", error: true });
  }
}

// ---- Listening ----

function finishSegment(segment, runs) {
  clearTimeout(waitingForSpeaker.get(segment));
  waitingForSpeaker.delete(segment);
  const at = lines.findIndex((l) => l.segment === segment);
  const updated = runs.map((run) => ({ ...run, segment }));
  if (at < 0) lines.push(...updated);
  else lines.splice(at, lines.filter((l) => l.segment === segment).length, ...updated);
  for (const line of updated) voices.hear(line.speaker);
  renderTranscript();
  const last = lines.at(-1);
  if (last?.segment === segment && voices.role(last.speaker) !== "you") suggest();
}

async function listen() {
  const model = MODELS[modelIndex];
  setStatus("Connecting...");
  let token;
  try {
    const res = await fetch("/api/token", { method: "POST" });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error);
    token = body.token;
  } catch (error) {
    return buttonsOnly(error.message);
  }
  if (!onCall) return;

  const session = crypto.randomUUID();
  let started = false;
  let problem = null;
  const conn = (connection = Scribe.connect({
    ...model,
    token,
    ...(book.sttUrl && { baseUri: book.sttUrl }),
    commitStrategy: CommitStrategy.VAD,
    vadSilenceThresholdSecs: 0.7,
    // Both voices matter here, so don't let the browser filter out the phone speaker.
    microphone: { echoCancellation: false, noiseSuppression: false, autoGainControl: true },
  }));

  conn.on(RealtimeEvents.SESSION_STARTED, () => { started = true; });
  conn.on(RealtimeEvents.AUDIO_STARTED, () => { setStatus("Listening", true); });
  conn.on(RealtimeEvents.PARTIAL_TRANSCRIPT, ({ text }) => {
    partial = text;
    $("partial").textContent = text;
    $("lines").scrollTop = $("lines").scrollHeight;
  });
  conn.on(RealtimeEvents.COMMITTED_TRANSCRIPT, ({ text, segment_index }) => {
    partial = "";
    retries = 0;
    $("partial").textContent = "";
    if (!text.trim()) return;
    const segment = `${session}:${segment_index ?? crypto.randomUUID()}`;
    const plain = [{ speaker: null, text: text.trim() }];
    if (!model.diarize) return finishSegment(segment, plain);
    // Show the words now. Who said them follows a moment later.
    lines.push({ ...plain[0], segment });
    renderTranscript();
    waitingForSpeaker.set(segment, setTimeout(() => finishSegment(segment, plain), 1200));
  });
  conn.on(RealtimeEvents.DIARIZED_TRANSCRIPT, ({ words, segment_index }) => {
    // Speaker ids restart with every connection, so a reconnect needs its own prefix.
    const own = words.map((w) => ({ ...w, speaker_id: w.speaker_id ? `${session}:${w.speaker_id}` : null }));
    const runs = splitBySpeaker(own);
    if (runs.length) finishSegment(`${session}:${segment_index}`, runs);
  });
  conn.on(RealtimeEvents.SPEAKERS_MERGED, ({ from_speaker_id, to_speaker_id }) => {
    const [from, to] = [`${session}:${from_speaker_id}`, `${session}:${to_speaker_id}`];
    voices.merge(from, to);
    for (const line of lines) if (line.speaker === from) line.speaker = to;
    renderTranscript();
  });
  conn.on(RealtimeEvents.ERROR, (error) => { problem ??= error; });
  conn.on(RealtimeEvents.CLOSE, () => {
    if (connection !== conn || !onCall) return;
    connection = null;
    const type = problem?.message_type;
    const reason = problem?.error ?? problem?.message ?? "The connection dropped.";
    console.warn("Transcription ended", type, reason);
    if (["NotAllowedError", "NotFoundError", "NotReadableError"].includes(problem?.name)) {
      return buttonsOnly("The microphone is blocked or missing. Allow it in the browser, then start again.");
    }
    if (FATAL.includes(type)) return buttonsOnly(`ElevenLabs: ${reason}`);
    if (!started && modelIndex < MODELS.length - 1) {
      modelIndex += 1;
      return listen();
    }
    if (retries < 4) {
      retries += 1;
      // Either person may talk first after a drop, so don't guess. The AI works it out.
      if (lines.length) voices.guess = false;
      setStatus("Reconnecting...");
      return setTimeout(() => onCall && listen(), 500 * retries);
    }
    buttonsOnly(`Listening stopped: ${reason}`);
  });
}

function buttonsOnly(reason) {
  connection = null;
  $("help").hidden = true;
  setStatus("Buttons only");
  if (reason) show({ source: "Not listening, buttons still work", say: reason, error: true });
}

// ---- Controls ----

$("start").onclick = () => {
  onCall = true;
  lines = [];
  voices = new Voices();
  partial = "";
  modelIndex = 0;
  retries = 0;
  renderTranscript();
  $("start").hidden = true;
  $("stop").hidden = false;
  $("consent").hidden = false;
  setStatus("Not listening yet");
  show({ source: "Say this first", say: personalise(book.consent), tip: "Nothing is being recorded until they say yes." });
};

$("yes").onclick = () => {
  $("consent").hidden = true;
  $("help").hidden = false;
  const first = book.stages[0];
  show({ source: `You talk first: ${first?.title ?? "Opener"}`, say: personalise(first?.say ?? "") });
  $("yes").blur();
  listen();
};

$("no").onclick = () => {
  $("consent").hidden = true;
  buttonsOnly();
  const first = book.stages[0];
  show({ source: `No problem. ${first?.title ?? "Opener"}`, say: personalise(first?.say ?? "") });
};

$("stop").onclick = () => {
  onCall = false;
  request?.abort();
  for (const timer of waitingForSpeaker.values()) clearTimeout(timer);
  waitingForSpeaker.clear();
  connection?.close();
  connection = null;
  partial = "";
  $("partial").textContent = "";
  $("consent").hidden = true;
  $("help").hidden = true;
  $("stop").hidden = true;
  $("start").hidden = false;
  setStatus("Not listening");
  show({
    source: "Call ended",
    say: lines.length ? "Copy the transcript now if you want to keep it. It isn't saved." : "Ready for the next one.",
  });
};

$("copy").onclick = async () => {
  await navigator.clipboard.writeText(formatTranscript(lines, voices, book.me));
  $("copy").textContent = "Copied";
  setTimeout(() => ($("copy").textContent = "Copy"), 1500);
};

$("help").onclick = () => { $("help").blur(); suggest(true); };
document.addEventListener("keydown", (event) => {
  if (event.code !== "Space" || $("help").hidden || event.target.matches("input, button")) return;
  event.preventDefault();
  suggest(true);
});
$("prospect").onsubmit = (event) => event.preventDefault();

addButtons("objections", book.objections, "They said");
addButtons("stages", book.stages, "Stage");
