import type { Metadata } from "next";
import { PaperPage } from "@/app/components/CorpusArticle";

// Booking pages are for people Karthik sends the link to; keep them out of search.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function MeetLayout({ children }: { children: React.ReactNode }) {
  return <PaperPage>{children}</PaperPage>;
}
