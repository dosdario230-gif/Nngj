import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parsePlaybook, buildSystemPrompt } from "../playbook.js";
import { fill, splitBySpeaker, formatTranscript, parseSuggestion, Voices } from "../public/logic.js";

const example = await readFile(new URL("../playbook.example.md", import.meta.url), "utf8");

test("the example playbook parses, with Windows line endings too", () => {
  for (const text of [example, example.replace(/\n/g, "\r\n")]) {
    const book = parsePlaybook(text);
    assert.equal(book.me, "Your name");
    assert.deepEqual(book.stages.map((s) => s.title), ["Opener", "Discovery", "Close"]);
    assert.equal(book.stages[1].notes.length, 2);
    assert.equal(book.objections[0].say, "Totally fair to ask. Compared to what?");
    assert.match(buildSystemPrompt(book), /### Too expensive/);
  }
});

test("a missing section is named in the error", () => {
  assert.throws(() => parsePlaybook(example.replace("## Facts", "## Fax")), /"## facts"/);
});

test("fill uses the details, and natural words when they are blank", () => {
  assert.equal(fill("Hi {name} at {company}", { name: "Rick", company: "" }), "Hi Rick at your company");
});

test("one stretch of speech with two voices becomes two lines", () => {
  const words = [
    { text: "Fair?", speaker_id: "a" }, { text: " ", speaker_id: null },
    { text: "Yeah,", speaker_id: "b" }, { text: " ", speaker_id: null }, { text: "sure.", speaker_id: "b" },
  ];
  assert.deepEqual(splitBySpeaker(words), [{ speaker: "a", text: "Fair?" }, { speaker: "b", text: "Yeah, sure." }]);
});

test("the first voice is the salesperson, and a click fixes a wrong guess", () => {
  const voices = new Voices();
  const lines = [{ speaker: "s1:a", text: "Hi" }, { speaker: "s1:b", text: "Hey" }, { speaker: null, text: "Uh" }];
  for (const l of lines) voices.hear(l.speaker);
  assert.equal(formatTranscript(lines, voices, "Sam"), "Sam: Hi\nProspect: Hey\nUnknown: Uh");
  voices.correct("s1:a", lines.map((l) => l.speaker));
  assert.equal(formatTranscript(lines, voices, "Sam"), "Prospect: Hi\nSam: Hey\nUnknown: Uh");
});

test("fixing the only voice heard so far makes the next one the salesperson", () => {
  const voices = new Voices();
  voices.hear("s1:a");
  voices.correct("s1:a", ["s1:a"]);
  voices.hear("s1:b");
  assert.deepEqual([voices.role("s1:a"), voices.role("s1:b")], ["them", "you"]);
});

test("a reconnect keeps old names and does not guess new ones", () => {
  const voices = new Voices();
  for (const v of ["s1:a", "s1:b"]) voices.hear(v);
  voices.guess = false;
  for (const v of ["s2:a", "s2:b"]) voices.hear(v);
  assert.deepEqual(["s1:a", "s1:b", "s2:a"].map((v) => voices.role(v)), ["you", "them", "unknown"]);
  voices.correct("s2:b", ["s1:a", "s1:b", "s2:a", "s2:b"]);
  assert.deepEqual(["s1:a", "s2:a", "s2:b"].map((v) => voices.role(v)), ["you", "them", "you"]);
});

test("suggestions parse at every point while streaming", () => {
  const full = 'SAY: Compared to what?\nTIP: Objection, then ask for the close';
  for (let i = 0; i <= full.length; i++) {
    const { kind, say } = parseSuggestion(full.slice(0, i));
    assert.notEqual(kind, "error");
    assert.ok("Compared to what?".startsWith(say), `leaked "${say}" at ${i}`);
  }
  assert.deepEqual(parseSuggestion(full), { kind: "say", say: "Compared to what?", tip: "Objection, then ask for the close" });
  assert.equal(parseSuggestion("WAIT").kind, "wait");
  assert.deepEqual(parseSuggestion("\nERROR: Bad key").say, "Bad key");
});
