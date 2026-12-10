# Candle: blow-out cake web app

## Goal
A mobile-first web page. A photo of two hands holding a cake with one lit candle. The user blows into the phone microphone; the flame goes out and a wisp of smoke rises. A button relights the candle.

## Stack and constraints
- Vite + vanilla JavaScript (ES modules). No framework, no TypeScript, no CSS framework.
- Static output (`vite build`). Must be served over HTTPS (getUserMedia requires a secure context).
- Design frame: 390x844 CSS px, mobile first. On desktop show the same 390px column centered on a white page.
- UI language: Russian. Code, comments, commit messages and reports: English.
- Allowed external requests at runtime: Google Fonts only (Cormorant Garamond italic 500, Inter 400/500).
- Privacy: microphone audio is analysed in memory only. Never record, store, or send it anywhere. Release the microphone as soon as it is not needed.
- Visual source of truth: the sketch at https://claude.ai/artifact/CJPSPpd69L5rMjDgBuaFgQ and the images in /public/img.

## Repo layout
- index.html, src/main.js, src/style.css, src/state.js
- src/ui/ (screen, flame, smoke), src/audio/ (mic, features, blowDetector, config, debug)
- public/img/cake-lit.jpg, public/img/cake-out.jpg
- docs/SOURCES.md (every external fact with its URL)

## Working rules
1. One prompt = one small series of commits. Run the app and check every acceptance criterion before you report.
2. Do not add dependencies without asking. Do not touch files unrelated to the task.
3. Teach mode. Anna is learning engineering, so after each stage explain the code block by block. For every variable, constant and parameter state: what it is, its value, why it is needed, where the value comes from (library default / our choice / derived, with the formula), and the alternatives with their trade-offs.
4. Sources. For every non-obvious technical fact give the URL and append it to docs/SOURCES.md. If you cannot find a source, say "empirical" or "my assumption" instead of presenting it as fact.
5. Hand-written parts. Where a prompt says ANNA WRITES THIS, create a stub with a TODO and a hint list. Do not implement it unless Anna asks.
6. Ambiguity. If two reasonable options exist, take the simpler one, state it in the report and continue. Ask only when the choice is hard to undo.
7. Honesty. Never claim something works unless you ran it. For audio and device behaviour say explicitly what could only be checked on a real phone.

## Report format (English, short, dry)
1. What changed (files).
2. How to run it.
3. Acceptance checklist, each item pass / fail / not testable here.
4. Open questions or risks (max 3).
