// Pure helpers, kept apart from the page so they can be tested.

export const fill = (text, values) =>
  text.replace(/\{(name|company|area|me)\}/g, (_, key) => {
    const fallback = { name: "there", company: "your company", area: "your area", me: "me" };
    return (values[key] ?? "").trim() || fallback[key];
  });

// Splits one stretch of speech into runs, one per speaker.
export function splitBySpeaker(words) {
  const runs = [];
  for (const word of words) {
    const last = runs.at(-1);
    const speaker = word.speaker_id ?? last?.speaker ?? null;
    if (last && (last.speaker === speaker || last.speaker === null)) {
      last.text += word.text;
      last.speaker = speaker;
    } else {
      runs.push({ speaker, text: word.text });
    }
  }
  return runs.map((r) => ({ ...r, text: r.text.trim() })).filter((r) => r.text);
}

const sessionOf = (voice) => voice.split(":")[0];

// Remembers which voice is the salesperson. Voices are "session:id", and ids
// restart with every connection, so each session is worked out on its own.
export class Voices {
  roles = new Map(); // voice -> "you" or "them"
  guess = true;      // the salesperson talks first at the start of a call

  hear(voice) {
    if (!voice || this.roles.has(voice)) return;
    const known = [...this.roles].filter(([v]) => sessionOf(v) === sessionOf(voice)).map(([, role]) => role);
    if (known.includes("you")) this.roles.set(voice, "them");
    else if (this.guess) this.roles.set(voice, "you");
  }

  // Someone clicked the name on a line because it was wrong.
  correct(voice, heard) {
    const others = [...new Set(heard)].filter((v) => v && v !== voice && sessionOf(v) === sessionOf(voice));
    const wasYou = this.roles.get(voice) === "you";
    this.roles.set(voice, wasYou ? "them" : "you");
    for (const other of others) this.roles.set(other, wasYou && other === others.at(-1) ? "you" : "them");
    this.guess = true; // with one voice so far, the next new one is the other person
  }

  merge(from, to) {
    if (!this.roles.has(to) && this.roles.has(from)) this.roles.set(to, this.roles.get(from));
  }

  role(voice) {
    return this.roles.get(voice) ?? "unknown";
  }
}

export const speakerLabel = (role, myName) => ({ you: myName, them: "Prospect" })[role] ?? "Unknown";

export const formatTranscript = (lines, voices, myName) =>
  lines.map((l) => `${speakerLabel(voices.role(l.speaker), myName)}: ${l.text}`).join("\n");

// Reads the AI's answer while it is still arriving.
export function parseSuggestion(raw) {
  const error = raw.match(/ERROR: ([\s\S]*)/)?.[1]?.trim();
  if (error) return { kind: "error", say: error, tip: "" };
  const text = raw.trimStart();
  if (/^WAIT\b/.test(text)) return { kind: "wait", say: "", tip: "" };
  const say = text.match(/SAY:\s*([\s\S]*?)(?=\n\s*T(?:I(?:P(?::|$)|$)|$)|$)/)?.[1]?.trim() ?? "";
  const tip = text.match(/\n\s*TIP:\s*(.*)/)?.[1]?.trim() ?? "";
  return { kind: say ? "say" : "pending", say: say.replace(/^["“]|["”]$/g, ""), tip };
}
