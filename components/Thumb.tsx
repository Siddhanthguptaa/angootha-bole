// The brand mark: a thumbprint whorl. It is the mic button, the consent seal and the logo.

export function Thumbprint({ size = 44, color = "currentColor", inked = false }: { size?: number; color?: string; inked?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 56" fill="none" aria-hidden>
      {inked && <path d="M24 2C11 2 3 12 3 26v8c0 12 9 20 21 20s21-8 21-20v-8C45 12 37 2 24 2Z" fill={color} opacity="0.18" />}
      <g stroke={color} strokeWidth="2.6" strokeLinecap="round">
        <path d="M9 22C10 12 16 6 24 6s14 6 15 16" />
        <path d="M6 33v-7" />
        <path d="M42 26v6" />
        <path d="M13 38V25c0-7 5-12 11-12s11 5 11 12v4" />
        <path d="M35 35c0 6-1 10-3 13" />
        <path d="M19 45V26c0-3 2-6 5-6s5 3 5 6v8" />
        <path d="M29 40c0 4-1 7-2 9" />
        <path d="M24 27v24" />
        <path d="M8 40c1 4 3 7 6 10" />
      </g>
    </svg>
  );
}

export function BrandMark({ lang = "hi", tone = "light" }: { lang?: "hi" | "kn"; tone?: "light" | "dark" }) {
  return (
    <span className={`inline-flex items-center gap-2 ${tone === "light" ? "text-sheet" : "text-vermilion"}`}>
      <Thumbprint size={28} />
      <span className="font-display text-[26px] leading-none">{lang === "kn" ? "ಅಂಗೂಠಾ ಬೋಲೆ" : "अँगूठा बोले"}</span>
    </span>
  );
}
