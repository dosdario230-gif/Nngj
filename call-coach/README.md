# Call Coach

Put a sales call on speaker next to your laptop. Call Coach transcribes it and shows the next line to say.

## Set up

1. Install [Node.js](https://nodejs.org) (LTS).
2. Copy `playbook.example.md` to `playbook.md` and write your own facts, stages and objections.
3. On Windows, double-click `start.bat`. It asks for your two keys the first time, then opens the app.
   On Mac or Linux: `cp .env.example .env`, add the keys, then `npm install && npm start`.

Keys go in `.env`: ElevenLabs hears the call, Claude writes the line. Instead of a Claude key you can run
`ant auth login` (or set `ANTHROPIC_API_KEY`; ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart).

## On a call

1. Type who you're calling and press **Start call**.
2. Read the permission line. The microphone stays off until you click that they said yes.
3. Talk first, so the app learns your voice. If a name in the transcript is wrong, click it.
4. Press **Space** for a line at any time, or use the objection buttons, which work without AI.

Many places, including Florida and California, require everyone on a call to agree before it is recorded or
transcribed. The audio goes to ElevenLabs and the text to Claude. The app itself saves nothing.

## Good to know

- `.env` and `playbook.md` are never committed.
- Restart the app after changing either one.
- `COACH_MODEL` in `.env` changes the Claude model.
- `npm test` runs the tests.
