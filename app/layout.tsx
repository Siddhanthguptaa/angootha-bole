import type { Metadata, Viewport } from "next";
import { Baloo_Tamma_2, Noto_Sans, Noto_Sans_Devanagari, Noto_Sans_Kannada, Rozha_One } from "next/font/google";
import "./globals.css";

const noto = Noto_Sans({ variable: "--font-noto", subsets: ["latin"], weight: ["400", "500", "600", "700", "800"] });
const deva = Noto_Sans_Devanagari({ variable: "--font-deva", subsets: ["devanagari"], weight: ["400", "500", "600", "700", "800"] });
const knda = Noto_Sans_Kannada({ variable: "--font-knda", subsets: ["kannada"], weight: ["400", "500", "600", "700", "800"] });
const rozha = Rozha_One({ variable: "--font-rozha", subsets: ["devanagari", "latin"], weight: "400" });
const tamma = Baloo_Tamma_2({ variable: "--font-tamma", subsets: ["kannada", "latin"], weight: ["700", "800"] });

export const metadata: Metadata = {
  title: "Angootha Bole · अँगूठा बोले",
  description: "Hear your loan paper in your own language before you put your thumb on it. अँगूठा लगाने से पहले, कागज़ बोलेगा।",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#d7261e",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="hi" className={`${noto.variable} ${deva.variable} ${knda.variable} ${rozha.variable} ${tamma.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
