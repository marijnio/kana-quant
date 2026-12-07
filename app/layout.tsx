import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kana — Local AI Trading Execution Coach & Chart Journal",
  description:
    "Screenshot-driven local trading journal and student-coached execution desk powered by Gemini and your local trading book library.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#090b10] text-slate-100 antialiased selection:bg-sky-500/30 selection:text-sky-100">
        {children}
      </body>
    </html>
  );
}
