---
version: 1
slug: "components-sessionapp-tsx"
primary_target: "components/SessionApp.tsx"
related_targets: ["components/Cards.tsx","components/Camera.tsx","app/page.tsx","app/r/[token]/page.tsx","app/dashboard/page.tsx"]
---

# Borrower session (and its family: home, receipt, dashboard)

Mode: operate. Primary audience: low-literacy borrowers, in Hindi or Kannada, on the agent's phone. They must understand each loan term by voice plus picture before consenting. Secondary audiences: the agent (home) and the manager (dashboard), in the same world but calmer and denser.

Constraints:
- Light theme only, built for sunlight.
- Touch targets of at least 48 px; primary actions of at least 64 px.
- Every number on screen comes from the facts or the calculation.
- The check questions must never show their answers on screen.
- Kannada strings still need native review.

Memorable moment: the term sheet tears off the calendar pad when the borrower says "समझ गया".

## Direction contract

THESIS: The loan, explained as the family's bazaar calendar. Each term is one tear-off sheet carrying one monumental number, and the instalments are dates circled on the wall. It refuses the fintech stack of same-size white summary cards with a blue button.

OWN-WORLD:
- Colours: a marigold ground (#F2A91B) and white sheet stock (#FFFDF7). Vermilion (#D7261E) carries the header band and the numerals. Gold foil (#C9A227) draws the rules. Peacock blue (#0B5E7A) is reserved for "now": the voice dock, the current mark and the circled current date. Ink is #1D1410.
- Type and texture: Rozha One for Devanagari display numerals and heads, Baloo Tamma 2 for Kannada display, Noto Sans for body. Each sheet's top edge has a punched perforation. Finished terms are struck through, as on a marked family calendar.

STORY: The borrower hears and sees one term per sheet, interrupts or asks by voice, and tears the sheet with "समझ गया". They answer three checks on blank question sheets, then consent in their own words. They leave knowing the EMI, the count, the real cost and the penalty, and they get the same sheets on a receipt.

FIRST VIEWPORT (explain state, 390×844):
- A vermilion header band with the brand on the left and a language chip on the right.
- Under it, a journey rail of seven segments, each sized to its share of the session, with the current one in peacock.
- One tear-off sheet owns the middle: label with icon, a numeral of about 88px, a per-line, the number in words, the visual (note bundles, circled dates, cost bars), and the line from the paper.
- A peacock voice dock fixed at the bottom: the thumbprint mic (76px) on the left, the caption at 22px, a marigold "समझ गया" button and an outlined "फिर से" button.

FORM: Candidate 6 of my grounded list (bazaar calendar / tear-off sheet), chosen on the decision page after one re-roll; seed:ed9196fbabb014e9. Signature interaction: the sheet tears off on "understood" (a one-time 420ms tear with rotation, still under reduced motion), and changed numbers re-print in place.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
