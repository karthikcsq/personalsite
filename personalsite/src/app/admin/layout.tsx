import type { Metadata } from "next";
import { PaperPage } from "@/app/components/CorpusArticle";

// Karthik's own pages. Behind MEET_ADMIN_PASSWORD; kept out of search.
export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <PaperPage>{children}</PaperPage>;
}
