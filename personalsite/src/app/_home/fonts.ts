import { Newsreader, IBM_Plex_Mono } from "next/font/google";

// The site's two faces. Upright, except where a post asks for italics with <i>.
export const display = Newsreader({ subsets: ["latin"], style: ["normal", "italic"], axes: ["opsz"], variable: "--st-display", display: "swap" });
export const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--st-mono", display: "swap" });
