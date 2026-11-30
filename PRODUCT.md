# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary: the borrower.** A person about to put their thumb or signature on a loan document (microfinance Key Facts Statement, small-loan papers) that they cannot read well. Mostly women borrowers from microfinance and small-loan lenders, small farmers, older people, and family members signing on someone else's behalf. They speak Hindi or Kannada, often mixed with English words (loan, EMI, interest, late), with regional accents and long pauses, often in a noisy room with others present. Many are first-generation users of phone apps. They use the app on the **loan agent's phone**, handed to them for the session, and later open their own receipt from a QR code or link on a cheap Android phone.
- **Secondary: the field agent.** Starts a session, hands the phone to the borrower, and takes it back at the end. They cannot skip steps or record consent for the borrower.
- **Secondary: the lender's manager or compliance team.** Reviews the dashboard (understanding rate, which clauses confuse people, the needs-human queue) and downloads proof PDFs.

The borrower comes first in every design trade-off (confirmed by the user, 2026-11-29).

## Product Purpose

Angootha Bole ("the thumb speaks") explains a loan document out loud in the borrower's own language before they sign. They photograph the document; the app reads it, then explains the key terms one at a time, with every number taken exactly from the document. The borrower can interrupt and ask anything by voice. They show they understood by answering three check questions, and only then give consent in their own words, with their name. The lender gets a recording, a transcript and an acknowledgment PDF as proof. The borrower gets their own copy, with a voice replay.

Success: the borrower answers all checks correctly before consenting (pilot target 80% within two tries), the explanation takes under 3 minutes, and complaints about hidden charges fall.

## Positioning

- It explains the document *for the borrower*, not for the lender: from the document's own numbers it works out cash in hand, total repayable and the real yearly interest, and flags when the printed APR, the flat rate or the EMI doesn't add up.
- It never invents a number: if something is missing or unreadable, it says so and sends the borrower to the agent.
- Consent is earned through understanding, not collected as a thumbprint.

## Operating Context

- **Assisted use:** sessions happen at a branch, a group meeting or a doorstep, on the agent's phone, often in bright light or outdoors, with other people around.
- **Voice is the primary channel.** The screen supports the voice: borrowers who cannot read still need to understand each screen from icons, numbers and pictures of money.
- **Flow:** language → photo → reading → summary and point-by-point explanation → three check questions → consent (self or on behalf of someone else) → receipt and proof.
- **Failure paths are part of the normal flow:** noise, silence, interruptions ("ruko"), mixed language, missing or unclear fields, advice questions ("loan lena chahiye?"), and the needs-human outcome.
- **The demo document** is a synthetic microfinance Key Facts Statement from a fictional lender (`public/samples/`).

## Capabilities and Constraints

- Next.js mobile-first web app (App Router, Tailwind v4). Sarvam Saaras STT and Bulbul TTS (female voice at 0.9× pace), with a browser-speech fallback. Claude does the two-pass document reading and answers questions.
- Hindi and Kannada are supported in full (UI labels and speech); Hinglish code-mixing is accepted. The Kannada strings still need review by a native speaker.
- Must work on low-end Android in Chrome: large touch targets, readable in sunlight, light theme, little reliance on animation.
- Every number on screen and in speech comes from the extracted facts or the deterministic calculation, never from free model text.
- Not yet decided: deployment target, the real lender partner, a WhatsApp receipt (stretch goal).

## Brand Commitments

- **Name: Angootha Bole** (अँगूठा बोले, "the thumb speaks"), chosen by the user on 2026-11-29 to replace "Angootha se Awaaz". The user wants the brand to feel rural and catchy, easy to say.
- **Tone:** warm and protective, like a patient elder sister explaining things. On the borrower's side; never salesy, never bank-like (confirmed by the user).
- The thumb/thumbprint becoming a voice is the core metaphor.

## Evidence on Hand

- Five synthetic sample KFS documents (`public/samples/*.png`, defined in `lib/demo/samples.ts`), clearly marked SAMPLE.
- No real lender, customer, testimonial or pilot data yet. Do not fabricate partners, user counts, quotes or results.

## Product Principles

1. **Voice leads, the screen confirms.** Every screen must make sense to someone who cannot read it.
2. **A wrong number is worse than no number.** Show the source line, flag what is unclear, and send the borrower to a human.
3. **The borrower's side, always.** Surface the real cost; refuse to give advice; never pressure toward "yes".
4. **Understanding before consent.** Consent is the last step, in the borrower's own words, and it is reversible until confirmed.
5. **Both sides get proof.** Whatever the lender keeps, the borrower can see and hear too.

## Accessibility & Inclusion

Low literacy and first-time smartphone use are the baseline, not edge cases:
- big type and numbers, both in digits and in words;
- icons and pictures of money alongside every label;
- touch targets of at least 48 px, with primary actions much larger;
- high contrast for sunlight;
- respect for reduced-motion settings;
- buttons as a fallback for every voice action;
- Devanagari and Kannada fonts rendered properly.
