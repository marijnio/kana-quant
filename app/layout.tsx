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
    <html lang="en">
      <body className="min-h-screen bg-[#F4F8FC] text-[#1E2638] antialiased selection:bg-[#BCE3FA] selection:text-[#14334A]">
        {children}
      </body>
    </html>
  );
}
