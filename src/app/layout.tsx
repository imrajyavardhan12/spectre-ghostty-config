import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Analytics } from "@vercel/analytics/next";
import { StoreProvider } from "@/components/providers/StoreProvider";
import { Toaster } from "@/components/providers/Toaster";
import { NOTE_EARLY_INPUT } from "@/lib/utils/early-input";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

// Ghostty's default font, so keys and config lines read like the real thing.
const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
});

// Only the preview has text in italics, so other pages don't load it ahead of time.
const jetbrainsMonoItalic = JetBrains_Mono({
  subsets: ["latin"],
  style: "italic",
  variable: "--font-jetbrains-mono-italic",
  preload: false,
});

export const metadata: Metadata = {
  title: "Spectre - Ghostty Config Generator",
  description:
    "A beautiful, modern configuration generator for Ghostty terminal. Customize fonts, colors, keybindings, and more with an intuitive visual interface.",
  keywords: [
    "ghostty",
    "terminal",
    "config",
    "configuration",
    "generator",
    "theme",
    "fonts",
    "colors",
  ],
  authors: [{ name: "imrajyavardhan12" }],
  openGraph: {
    title: "Spectre - Ghostty Config Generator",
    description:
      "A beautiful, modern configuration generator for Ghostty terminal.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body
        className={`${inter.variable} ${jetbrainsMono.variable} ${jetbrainsMonoItalic.variable} font-sans antialiased`}
        suppressHydrationWarning
      >
        <script dangerouslySetInnerHTML={{ __html: NOTE_EARLY_INPUT }} />
        <StoreProvider>
          {children}
          <Toaster />
        </StoreProvider>
        <SpeedInsights />
        <Analytics />
      </body>
    </html>
  );
}
