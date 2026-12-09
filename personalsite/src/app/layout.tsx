import "@/app/globals.css";
import { Karla, Source_Serif_4 } from "next/font/google";
import { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import ConditionalChrome from "@/app/components/ConditionalChrome";
import { display, mono } from "@/app/_home/fonts";

const karla = Karla({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-karla",
  display: "swap",
  // Older faces: the reading pages and the home page set their own, so these
  // load only where something still uses them instead of on every page.
  preload: false,
});

const sourceSerif = Source_Serif_4({
  subsets: ["latin"],
  weight: ["400", "500"],
  style: ["normal", "italic"],
  variable: "--font-source-serif",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: {
    template: "%s · Karthik Thyagarajan",
    default: "Karthik Thyagarajan",
  },
  description:
    "Karthik Thyagarajan — researcher, builder, and writer. Explore his work, projects, writing, and involvement.",
  keywords: [
    "Karthik Thyagarajan",
    "Machine Learning",
    "Robotics",
    "Portfolio",
    "Purdue",
    "Engineer",
  ],
  authors: [{ name: "Karthik Thyagarajan" }],
  creator: "Karthik Thyagarajan",
  // Must match the host the site actually serves on, since every relative
  // `alternates.canonical` below resolves against it. Apex here would have
  // pointed all canonicals at a domain that redirects.
  metadataBase: new URL("https://www.karthikthyagarajan.com"),
  // Make the preferred root explicit. Without this, the home page was the
  // only public route without a canonical URL, leaving Google to infer it
  // across the apex → www redirect chain.
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "en_US",
    url: "https://www.karthikthyagarajan.com",
    title: "Karthik Thyagarajan",
    description:
      "Karthik Thyagarajan — researcher, builder, and writer. Explore his work, projects, writing, and involvement.",
    siteName: "Karthik Thyagarajan",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${karla.variable} ${sourceSerif.variable} ${display.variable} ${mono.variable} h-full`}
    >
      <head>
        <link rel="alternate" type="application/rss+xml" href="/feed.xml" title="Karthik Thyagarajan — Writing" />
        {/* Discovery hint for agents that read the document but do not sniff
            well-known paths. /llms.txt is the full machine-readable index. */}
        <link
          rel="alternate"
          type="text/markdown"
          href="/llms.txt"
          title="Machine-readable index of everything on this site"
        />
      </head>
      <body className="h-full m-0 p-0 bg-surface text-ink antialiased">
        <ConditionalChrome>{children}</ConditionalChrome>
        <Analytics />
      </body>
    </html>
  );
}
