import test from "node:test";
import assert from "node:assert/strict";
import { cleanPath, sourceOf, isBot, deviceOf, isRead, summarize } from "../src/lib/views/clean.ts";

test("cleanPath keeps pages and drops private or odd paths", () => {
  assert.equal(cleanPath("/blog/essay?utm_source=x#top"), "/blog/essay");
  assert.equal(cleanPath("/notes/project/foo/"), "/notes/project/foo");
  assert.equal(cleanPath("/"), "/");
  assert.equal(cleanPath("/admin/views"), null);
  assert.equal(cleanPath("/admin"), null);
  assert.equal(cleanPath("/meet/manage/secret-token"), null);
  assert.equal(cleanPath("/api/views"), null);
  assert.equal(cleanPath("//evil.com"), null);
  assert.equal(cleanPath("https://x.com/a"), null);
  assert.equal(cleanPath(42), null);
  assert.equal(cleanPath("/" + "a".repeat(300)), null);
});

test("sourceOf prefers a tag, then the referring host, and ignores this site", () => {
  assert.equal(sourceOf("https://www.linkedin.com/feed/", null, "www.karthikthyagarajan.com"), "linkedin.com");
  assert.equal(sourceOf("https://t.co/abc", null, null), "x.com");
  assert.equal(sourceOf("https://www.google.co.uk/", null, null), "google");
  assert.equal(sourceOf("https://karthikthyagarajan.com/blog", null, "www.karthikthyagarajan.com"), null);
  assert.equal(sourceOf("android-app://com.linkedin.android/", null, null), "linkedin.com");
  assert.equal(sourceOf("", "Newsletter", null), "newsletter");
  assert.equal(sourceOf("not a url", null, null), null);
  assert.equal(sourceOf(undefined, undefined, null), null);
});

test("bots and devices", () => {
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148";
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 Chrome/120 Safari/537.36";
  assert.equal(isBot(iphone), false);
  assert.equal(isBot("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"), true);
  assert.equal(isBot(""), true);
  assert.equal(deviceOf(iphone), "mobile");
  assert.equal(deviceOf(mac), "desktop");
  assert.equal(deviceOf("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)"), "tablet");
});

test("a read needs depth and time", () => {
  assert.equal(isRead(30_000, 80), true);
  assert.equal(isRead(5_000, 100), false);
  assert.equal(isRead(120_000, 40), false);
});

test("summarize counts pages, daily visitors and fills empty days", () => {
  const row = (at, path, visitor, extra = {}) => ({ at, path, visitor, source: null, country: null, device: "desktop", engaged_ms: 0, depth: 0, ...extra });
  const rows = [
    row("2026-12-01T15:00:00Z", "/blog/a", "v1", { engaged_ms: 60_000, depth: 90, source: "linkedin.com", country: "US" }),
    row("2026-12-01T16:00:00Z", "/blog/a", "v1", { engaged_ms: 10_000, depth: 30 }),
    row("2026-12-01T17:00:00Z", "/", "v2"),
    row("2026-12-03T15:00:00Z", "/blog/a", "v1", { engaged_ms: 30_000, depth: 100, source: "linkedin.com" }),
  ];
  const s = summarize(rows, "America/New_York", new Date("2026-12-01T12:00:00Z"), new Date("2026-12-03T20:00:00Z"));
  assert.equal(s.views, 4);
  assert.equal(s.visitors, 3); // v1 and v2 on the 1st, v1 again on the 3rd
  assert.equal(s.reads, 2);
  assert.deepEqual(s.days.map((d) => [d.day, d.views]), [["2026-12-01", 3], ["2026-12-02", 0], ["2026-12-03", 1]]);
  const a = s.pages.find((p) => p.path === "/blog/a");
  assert.deepEqual({ views: a.views, visitors: a.visitors, reads: a.reads, medianMs: a.medianMs, avgDepth: a.avgDepth }, { views: 3, visitors: 2, reads: 2, medianMs: 30_000, avgDepth: 73 });
  assert.deepEqual(s.sources, [{ name: "linkedin.com", views: 2 }]);
});
