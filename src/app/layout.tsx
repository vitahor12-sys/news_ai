import type { Metadata } from "next";
import {
  Plus_Jakarta_Sans,
  DM_Sans,
  Kantumruy_Pro,
  Noto_Sans_Khmer,
  JetBrains_Mono,
} from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-dm-sans",
  display: "swap",
});

const kantumruy = Kantumruy_Pro({
  subsets: ["khmer", "latin"],
  weight: ["500", "600", "700"],
  variable: "--font-kantumruy",
  display: "swap",
});

const notoKhmer = Noto_Sans_Khmer({
  subsets: ["khmer"],
  weight: ["400", "500", "600"],
  variable: "--font-noto-khmer",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "NewsSlide AI Studio",
  description:
    "AI-powered newsroom studio that transforms uploaded screenshots and images into researched 5-minute Khmer/English broadcast scripts, sourced visual storyboards, Edge TTS narration, and rendered MP4 video slides.",
  openGraph: {
    title: "NewsSlide AI Studio",
    description:
      "AI-powered newsroom studio that transforms uploaded screenshots and images into researched 5-minute Khmer/English broadcast scripts, sourced visual storyboards, Edge TTS narration, and rendered MP4 video slides.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="km"
      className={`${plusJakarta.variable} ${dmSans.variable} ${kantumruy.variable} ${notoKhmer.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-[#F6F7F9] text-[#111827] antialiased">
        {children}
      </body>
    </html>
  );
}
