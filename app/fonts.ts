import localFont from "next/font/local";
import { Inter, JetBrains_Mono } from "next/font/google";

export const clashDisplay = localFont({
  src: [
    { path: "../src/fonts/clash-display-500-normal.woff2", weight: "500", style: "normal" },
    { path: "../src/fonts/clash-display-600-normal.woff2", weight: "600", style: "normal" },
    { path: "../src/fonts/clash-display-700-normal.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-clash-display",
  display: "swap",
});

export const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  display: "swap",
});
