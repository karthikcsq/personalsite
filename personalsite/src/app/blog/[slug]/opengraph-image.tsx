import { OG_CONTENT_TYPE, OG_SIZE, renderArticleCard } from "@/lib/og/card";
import { getPostBySlug, getSortedPosts } from "@/utils/blogUtils";

export const alt = "Writing by Karthik Thyagarajan";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export async function generateStaticParams(): Promise<{ slug: string }[]> {
  return getSortedPosts().map((p) => ({ slug: p.slug }));
}

export default async function BlogOpengraphImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await getPostBySlug(slug);
  return renderArticleCard({ title: post.title, kicker: post.kind || "Essay" });
}
