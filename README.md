# Angootha Bole (अँगूठा बोले): the thumb speaks

A voice-first explainer for loan documents, built for the Scaler × Wispr Flow *India Runs on Voice* hackathon.
A borrower who can't read the Key Facts Statement hears every key term in Hindi or Kannada and asks
questions by voice. They prove they understood by answering three check questions, and only then give
consent in their own words. The lender gets a recording, a transcript and a PDF as proof. The borrower
gets their own copy through a QR code.

## Run it

```bash
npm install
cp .env.example .env.local      # then fill in the keys (see below)
npm run samples                 # renders the sample KFS images into public/samples
npm run dev                     # http://localhost:3000
```

To test on a phone, open the dev server over HTTPS (mic and camera need it). Use a tunnel such as
`cloudflared tunnel --url http://localhost:3000` and set `APP_BASE_URL` to the tunnel URL.

| Key | Needed for | Without it |
|---|---|---|
| `ANTHROPIC_API_KEY` | Reading real photos (two independent passes), answering free-form questions, grading meaning | Built-in sample documents only; questions answered by keyword routing |
| `SARVAM_API_KEY` | Saaras STT (auto language detect, code-mix) and Bulbul TTS at 0.9× pace, barge-in via Silero VAD | Browser Web Speech API (Chrome), tap to interrupt |
| `DASHBOARD_PIN` | Lender dashboard | defaults to `1234` |

## How a session goes

1. **Start**: the agent starts a session on their phone and hands it over. The app greets in Hindi and Kannada and detects the language from the first reply.
2. **Photo**: the camera opens with a frame guide. Blur and darkness are checked on the device, so a bad photo is rejected in about a second. Multi-page documents are supported.
3. **Read**: Claude reads the photo twice, independently. Pass A returns a fixed schema with each value's verbatim source line. Pass B returns a line-by-line transcription. A number counts as "found" only if it appears in its own source line and pass B shows the same number on the same line. Anything else is **unverified**, and the app says "I couldn't read this clearly, ask the agent" instead of a number.
4. **Summary and explanation**: the app explains one point at a time, pausing after each. The borrower can interrupt ("ruko"), ask anything ("late hua toh kya hoga?", "zameen jayegi kya?"), or ask for a repeat.
5. **Asli hisaab (real cost)**: from the document's own numbers the app works out cash in hand (loan minus upfront fees), total repayable, total cost and the APR (via IRR). It flags a printed APR that ignores fees, a flat rate that hides a higher real rate, and an EMI that doesn't match the stated rate.
6. **Checks**: three teach-back questions. Numbers are graded deterministically (spoken Hindi/Kannada number words are parsed into digits); clauses are graded by meaning. A wrong answer gets a re-explanation; two wrong answers mean **needs a human**, and consent is impossible.
7. **Consent**: the app asks whether the borrower is signing for themselves or for someone else. Consent must be given in the borrower's own words, with their name, and is read back to them before it is recorded. "Pata nahi" or "haan, lekin…" record nothing.
8. **Proof**: a PDF with the photo, every fact with its source line and verification status, the arithmetic, the check answers, the full transcript, the consent audio's SHA-256 and a record digest. The borrower's receipt page replays the whole explanation by voice.

## Guarantees enforced in code, not in the prompt

- **The LLM never writes a number.** Templates use slots such as `{emi_amount}` and `{calc.total_repay}`, which `lib/speech/render.ts` fills from verified facts and speaks as Indian-system words ("चार हज़ार आठ सौ पचास रुपये"). Model text that contains a bare number, in digits or in words, is rejected. A number inside a clause explanation (`{lit:7}`) is spoken only if it appears verbatim in that clause's source line.
- **Consent only in the consent step**, only after every check has passed, and only after it is read back to the borrower (`lib/flow/machine.ts`). A "theek hai" anywhere else never counts.
- **Missing or unclear means say so.** "Not written in this document" is a different message from "I couldn't read it clearly". Neither ever produces a guessed value.
- **PII masking**: Aadhaar, PAN, account and phone numbers are masked in stored text (`lib/redact.ts`).

## Code map

```
lib/flow/machine.ts      conversation state machine (pure; LLM injected as "brain")
lib/flow/prompts.ts      every spoken sentence, Hindi + Kannada, with slots
lib/flow/intent.ts       fast keyword intents (haan/nahi/ruko/…) + offline question routing
lib/speech/              number words (hi/kn), spoken-number parser, slot renderer
lib/money/calc.ts        cash in hand, total cost, IRR→APR, flat-rate / APR / EMI flags
lib/llm/extract.ts       two-pass extraction + deterministic cross-check
lib/llm/brain.ts         classify / grounded answer / meaning grade (Claude, schema-constrained)
lib/server/sarvam.ts     Saaras STT + Bulbul TTS (cached)
lib/voice/engine.ts      browser voice loop: VAD, barge-in, silence timers, fallbacks
components/Cards.tsx     visual money: note bundles, EMI dots, cost bars, source-line reveal
app/s/[id]               borrower session (agent's phone)
app/r/[token]            borrower receipt (QR)
app/dashboard            lender dashboard: understanding rate, confusion heatmap, needs-human queue
app/api/proof/[id]       acknowledgment PDF
```

## Tests and eval

```bash
npm test          # 68 tests: number words, spoken-number parsing, loan maths, state-machine safety rules, cross-check
npm run eval      # real extraction over the 5 sample images (needs ANTHROPIC_API_KEY); PASS = 0 numbers wrong
```

The sample documents (`/samples`) are synthetic and use a fictional lender:

| Sample | What it tests |
|---|---|
| `kfs-main` | Printed APR of 29%, but fees push the real APR to about 36% |
| `kfs-weekly-flat` | Kannada, weekly instalments, a 20% flat rate that hides a higher real rate |
| `kfs-missing-penalty` | No penalty line; the app must not invent one |
| `kfs-emi-mismatch` | EMI that doesn't match the stated rate |
| `kfs-blurry` | Blurred photo |

## 3-minute demo script

1. Home → start a session → "hand phone to borrower" → **▶**.
2. Say "हिंदी". Photograph the printed `kfs-main` (or use Agent ⋯ → sample).
3. Listen to the summary. Interrupt with **"ruko"**, then say "aage".
4. Ask **"late hua toh kya hoga?"** and then **"zameen jayegi kya?"**.
5. On the interest point, the app says the printed APR is 29% but the document's own numbers give about 36%.
6. Check 1: answer wrong ("paanch hazaar"). It re-explains. Then answer "चार हज़ार आठ सौ पचास".
7. Consent: "मैं सुनीता, इन शर्तों से सहमत हूँ" → "हाँ". Show the QR receipt, the PDF and the dashboard heatmap.
8. Second run in Kannada with `kfs-weekly-flat`. Answer "ಗೊತ್ತಿಲ್ಲ" at consent: nothing is recorded.

## Deploy on Vercel

1. Push this repo to GitHub, then run `npx vercel` (or import the repo at vercel.com/new).
2. In the Vercel project: **Storage → Create → Blob → Connect**. This adds `BLOB_READ_WRITE_TOKEN`; sessions, photos and consent audio are stored there, privately.
3. **Settings → Environment Variables:** `ANTHROPIC_API_KEY`, `SARVAM_API_KEY`, `AGENT_PIN` (needed on a public URL, so strangers can't spend your credits), and `DASHBOARD_PIN`. Then redeploy.
4. The proof PDF uses serverless Chromium (`@sparticuz/chromium`) on Vercel and your local Chrome on a laptop.
