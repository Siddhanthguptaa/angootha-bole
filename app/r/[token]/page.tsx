import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { receiptLines } from "@/lib/flow/machine";
import { sessionByToken } from "@/lib/server/store";
import { sarvamEnabled } from "@/lib/server/sarvam";
import { AllSheets, TermMarks } from "@/components/Cards";
import { ReceiptPlayer } from "@/components/ReceiptPlayer";
import { UI } from "@/components/labels";
import { BrandMark, Thumbprint } from "@/components/Thumb";

export default function ReceiptPage({ params }: PageProps<"/r/[token]">) {
  return (
    <Suspense fallback={<div className="flex min-h-dvh items-center justify-center"><Thumbprint size={64} color="#d7261e" /></div>}>
      <Receipt params={params} />
    </Suspense>
  );
}

const OUTCOME = {
  hi: { consented: "आपने सहमति दी", needs_human: "एजेंट से समझना बाकी है", declined: "सहमति नहीं दी गई", abandoned: "अधूरा रह गया", pending: "जारी है" },
  kn: { consented: "ನೀವು ಒಪ್ಪಿಗೆ ನೀಡಿದ್ದೀರಿ", needs_human: "ಏಜೆಂಟ್ ಬಳಿ ತಿಳಿಯಬೇಕಿದೆ", declined: "ಒಪ್ಪಿಗೆ ನೀಡಿಲ್ಲ", abandoned: "ಅಪೂರ್ಣ", pending: "ನಡೆಯುತ್ತಿದೆ" },
};

async function Receipt({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const s = await sessionByToken(token);
  if (!s || !s.facts) notFound();
  const lang = s.lang;
  const t = UI[lang];
  const consented = s.outcome === "consented";
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="bg-vermilion text-sheet">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-5 py-3">
          <BrandMark lang={lang} />
          <span className="text-[15px] font-bold">{t.receipt}</span>
        </div>
        <div className="h-1.5 bg-gold" />
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-14 pt-6">
        <section className="sheet pad isolate px-5 pb-6 pt-9">
          <div className="flex items-center gap-4">
            <div className={`flex h-20 w-20 shrink-0 items-center justify-center rounded-full ${consented ? "bg-peacock" : "bg-vermilion"} text-sheet`}>
              <Thumbprint size={48} inked={consented} />
            </div>
            <div>
              <h1 className={`font-display text-[34px] leading-tight ${consented ? "text-leaf" : "text-vermilion"}`}>{OUTCOME[lang][s.outcome ?? "pending"]}</h1>
              <p className="num text-[16px] font-semibold text-ink-soft">
                {s.consent.recorded?.name && <>{s.consent.recorded.name} · </>}
                {new Date(s.consent.recorded?.at ?? s.updatedAt).toLocaleString("en-IN")}
              </p>
              {s.facts.lender_name.status === "found" && <p className="text-[16px] font-semibold text-ink-soft">{String(s.facts.lender_name.value)}</p>}
            </div>
          </div>
          <div className="mt-6">
            <ReceiptPlayer
              sessionId={s.id}
              lines={receiptLines(s)}
              mode={sarvamEnabled() ? "sarvam" : "browser"}
              label={lang === "hi" ? "फिर से सुनिए" : "ಮತ್ತೆ ಕೇಳಿ"}
              stopLabel={lang === "hi" ? "रोकिए" : "ನಿಲ್ಲಿಸಿ"}
            />
          </div>
          {s.consent.recorded && (
            <div className="sheet-rule mt-6 pt-4">
              <p className="text-[15px] font-bold text-ink-soft">{lang === "hi" ? "आपने कहा था" : "ನೀವು ಹೇಳಿದ್ದು"}</p>
              <p className="mt-1 text-[22px] font-semibold text-peacock">“{s.consent.recorded.utterance}”</p>
              {s.consent.recorded.audioId && (
                <audio controls className="mt-3 w-full" src={`/api/files/${s.id}/${s.consent.recorded.audioId}?t=${s.receiptToken}`} />
              )}
            </div>
          )}
        </section>

        <div className="mt-8">
          <TermMarks lang={lang} current={-1} done={6} />
        </div>
        <div className="mt-8">
          <AllSheets facts={s.facts} calc={s.calc} lang={lang} />
        </div>

        <p className="mt-10 text-[15px] font-semibold leading-relaxed text-ink">
          {lang === "hi"
            ? "यह रसीद बताती है कि आपके कागज़ से आपको क्या समझाया गया। इस लिंक को संभाल कर रखिए। शिकायत: "
            : "ಈ ರಸೀದಿ ನಿಮ್ಮ ಕಾಗದದಿಂದ ನಿಮಗೆ ಏನು ವಿವರಿಸಲಾಯಿತು ಎಂದು ತೋರಿಸುತ್ತದೆ. ಈ ಲಿಂಕ್ ಇಟ್ಟುಕೊಳ್ಳಿ. ದೂರು: "}
          {s.facts.grievance_contact.status === "found" ? String(s.facts.grievance_contact.value) : lang === "hi" ? "लेंडर के शिकायत अधिकारी से पूछिए" : "ಸಾಲದಾತರ ದೂರು ಅಧಿಕಾರಿಯನ್ನು ಕೇಳಿ"}
        </p>
      </main>
    </div>
  );
}
