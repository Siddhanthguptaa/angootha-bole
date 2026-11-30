import { describe, expect, it } from "vitest";
import { hiInt, hiNumber, hiRupees } from "@/lib/speech/numbers-hi";
import { knInt, knRupees } from "@/lib/speech/numbers-kn";
import { parseNumbers, mentionsNumber } from "@/lib/speech/parse-number";
import { render } from "@/lib/speech/render";

describe("Hindi number words", () => {
  it.each([
    [0, "शून्य"],
    [5, "पाँच"],
    [99, "निन्यानबे"],
    [100, "एक सौ"],
    [850, "आठ सौ पचास"],
    [4850, "चार हज़ार आठ सौ पचास"],
    [50000, "पचास हज़ार"],
    [100000, "एक लाख"],
    [120000, "एक लाख बीस हज़ार"],
    [1234567, "बारह लाख चौंतीस हज़ार पाँच सौ सड़सठ"],
    [25000000, "दो करोड़ पचास लाख"],
  ])("%i → %s", (n, w) => expect(hiInt(n)).toBe(w));

  it("decimals and rupees", () => {
    expect(hiNumber(24.5)).toBe("चौबीस दशमलव पाँच");
    expect(hiRupees(500)).toBe("पाँच सौ रुपये");
  });
});

describe("Kannada number words", () => {
  it.each([
    [0, "ಸೊನ್ನೆ"],
    [12, "ಹನ್ನೆರಡು"],
    [25, "ಇಪ್ಪತ್ತು ಐದು"],
    [500, "ಐನೂರು"],
    [4850, "ನಾಲ್ಕು ಸಾವಿರ ಎಂಟುನೂರು ಐವತ್ತು"],
    [50000, "ಐವತ್ತು ಸಾವಿರ"],
    [120000, "ಒಂದು ಲಕ್ಷ ಇಪ್ಪತ್ತು ಸಾವಿರ"],
  ])("%i → %s", (n, w) => expect(knInt(n)).toBe(w));
  it("rupees", () => expect(knRupees(500)).toBe("ಐನೂರು ರೂಪಾಯಿ"));
});

describe("render: a model-written ₹ before a rupee slot is not doubled", () => {
  it("₹{lit:500:rupees}", () => {
    const r = render("हर किस्त पर ₹{lit:500:rupees} जुर्माना", {}, "hi", [500]);
    expect(r.display).toBe("हर किस्त पर ₹500 जुर्माना");
    expect(r.speak).toBe("हर किस्त पर पाँच सौ रुपये जुर्माना");
  });
});

describe("parseNumbers (spoken → digits)", () => {
  it.each([
    ["हर महीने 4,850 रुपये", [4850]],
    ["चार हज़ार आठ सौ पचास", [4850]],
    ["4 हज़ार 850", [4850]],
    ["एक लाख बीस हज़ार", [120000]],
    ["बारह महीने तक", [12]],
    ["12 महीने, 4850 रुपये", [12, 4850]],
    ["₹50,000 ka loan", [50000]],
    ["char hazaar aath sau pachaas", [4850]],
    ["१२ महीने", [12]],
    ["ನಾಲ್ಕು ಸಾವಿರ ಎಂಟುನೂರು ಐವತ್ತು", [4850]],
    ["pata nahi", []],
  ])("%s", (t, expected) => expect(parseNumbers(t)).toEqual(expected));

  it("round trip: every Hindi rendering parses back", () => {
    for (const n of [1, 7, 19, 45, 99, 101, 999, 1000, 4850, 12345, 99999, 100000, 250000, 1234567]) {
      expect(parseNumbers(hiInt(n))).toEqual([n]);
      expect(parseNumbers(knInt(n))).toEqual([n]);
    }
  });

  it("mentionsNumber", () => {
    expect(mentionsNumber("haan 4850 dena hai", 4850)).toBe(true);
    expect(mentionsNumber("haan 4800 dena hai", 4850)).toBe(false);
  });
});
