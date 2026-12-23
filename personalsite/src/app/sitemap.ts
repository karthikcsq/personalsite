import type { MetadataRoute } from "next";
import { GAME } from "@/data/game";
import { getSortedPosts } from "@/utils/blogUtils";
import { getAllNotes, noteHref } from "@/utils/notesUtils";

const SITE = "https://www.karthikthyagarajan.com";

// Generated at build time and served at /sitemap.xml. Everything listed here
// is statically rendered, so lastModified is the build date for pages whose
// source has no date of its own.
export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = (
    [
      { url: `${SITE}/`, changeFrequency: "weekly", priority: 1 },
      { url: `${SITE}/brief`, changeFrequency: "monthly", priority: 0.8 },
      { url: `${SITE}${GAME.href}`, changeFrequency: "monthly", priority: 0.7 },
      { url: `${SITE}/privacy`, changeFrequency: "yearly", priority: 0.2 },
    ] satisfies MetadataRoute.Sitemap
  ).map((r) => ({ ...r, lastModified: now }));

  const posts: MetadataRoute.Sitemap = getSortedPosts().map((post) => {
    const parsed = new Date(post.date);
    return {
      url: `${SITE}/blog/${post.slug}`,
      lastModified: Number.isNaN(parsed.getTime()) ? now : parsed,
      changeFrequency: "yearly",
      priority: 0.7,
    };
  });

  const notes: MetadataRoute.Sitemap = getAllNotes().map((note) => ({
    url: `${SITE}${noteHref(note.kind, note.slug)}`,
    lastModified: now,
    changeFrequency: "monthly",
    priority: 0.8,
  }));

  return [...staticRoutes, ...posts, ...notes];
}
