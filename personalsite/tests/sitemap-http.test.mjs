import assert from 'node:assert/strict';
import test from 'node:test';

const base = process.env.SEO_BASE_URL;

// Run against the built site: SEO_BASE_URL=http://127.0.0.1:3109 node --test tests/sitemap-http.test.mjs
// Skip in the ordinary unit suite, which does not start a server.
test('sitemap lists only final, self-canonical HTML pages', { skip: !base }, async () => {
  const xmlResponse = await fetch(`${base}/sitemap.xml`);
  assert.equal(xmlResponse.status, 200);
  const urls = [...(await xmlResponse.text()).matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((match) => match[1].replaceAll('&amp;', '&'));
  assert.ok(urls.length > 0);
  assert.equal(new Set(urls).size, urls.length, 'no duplicate sitemap entries');

  for (const url of urls) {
    const parsed = new URL(url);
    assert.equal(parsed.origin, 'https://www.karthikthyagarajan.com');
    assert.equal(parsed.search, '', `${url} is query state, not a separate canonical page`);
    assert.equal(parsed.hash, '');
    assert.ok(!/\/(raw|content|page|embed)(\/|$)|^\/api\//.test(parsed.pathname), `${url} is not a canonical HTML page`);
    assert.ok(parsed.pathname === '/' || !parsed.pathname.endsWith('/'), `${url} has a duplicate trailing slash`);
    const response = await fetch(new URL(parsed.pathname, base), { redirect: 'manual' });
    assert.equal(response.status, 200, `${url} must not redirect`);
    assert.match(response.headers.get('content-type') ?? '', /^text\/html/, `${url} must be HTML`);
    const html = await response.text();
    assert.doesNotMatch(response.headers.get('x-robots-tag') ?? '', /\b(?:noindex|none)\b/i, `${url} must be indexable`);
    const robotsTags = (html.match(/<meta\b[^>]*>/gi) ?? [])
      .filter((tag) => /\bname=["'](?:robots|googlebot)["']/i.test(tag))
      .map((tag) => tag.match(/\bcontent=["']([^"']*)["']/i)?.[1] ?? '');
    assert.ok(robotsTags.every((value) => !/\b(?:noindex|none)\b/i.test(value)), `${url} must not declare noindex`);
    const canonical = html.match(/<link\s+rel="canonical"\s+href="([^"]+)"/i)?.[1];
    assert.ok(canonical, `${url} must have a canonical`);
    assert.equal(new URL(canonical).href, url, `${url} must have its own canonical`);
  }

  const root = await fetch(base, { redirect: 'manual' });
  assert.equal(root.status, 200);
  assert.match(root.headers.get('content-type') ?? '', /^text\/html/, 'bare fetch of / must serve HTML');
  for (const agent of ['Googlebot', 'GPTBot']) {
    const response = await fetch(base, { headers: { 'User-Agent': agent } });
    assert.match(response.headers.get('content-type') ?? '', /^text\/html/, `${agent} gets HTML at the canonical root`);
  }
  for (const [section, anchor] of Object.entries({ work: 'work', projects: 'work', involvement: 'work', writing: 'writing' })) {
    const alias = await fetch(`${base}/${section}`, { redirect: 'manual' });
    assert.equal(alias.status, 308, `${section} is now a homepage section`);
    assert.equal(alias.headers.get('location'), `/#${anchor}`);
    assert.ok(!urls.includes(`https://www.karthikthyagarajan.com/${section}`));

    const queryUrl = await fetch(`${base}/?section=${section}`, { redirect: 'manual' });
    assert.equal(queryUrl.status, 200, `${section} query variants serve the homepage`);
    const html = await queryUrl.text();
    const canonical = html.match(/<link\s+rel="canonical"\s+href="([^"]+)"/i)?.[1];
    assert.equal(new URL(canonical).href, 'https://www.karthikthyagarajan.com/');
  }
  for (const sectionPath of ['/blog', '/notes']) {
    const response = await fetch(`${base}${sectionPath}`, { redirect: 'manual' });
    assert.equal(response.status, 308, `${sectionPath} is a redirect and must not be in the sitemap`);
    assert.ok(!urls.includes(`https://www.karthikthyagarajan.com${sectionPath}`));
  }
  assert.ok(urls.every((url) => !/^\/meet(?:\/|$)/.test(new URL(url).pathname)), 'booking URLs stay out of the sitemap');
  for (const bookingPath of ['/meet', '/meet/admin']) {
    const response = await fetch(`${base}${bookingPath}`, { redirect: 'manual' });
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /<meta\b[^>]*\bname="robots"[^>]*\bcontent="[^"]*\bnoindex\b/i, `${bookingPath} stays out of search`);
  }
  const raw = await fetch(`${base}/notes/project/caladrius/raw`);
  assert.match(raw.headers.get('x-robots-tag') ?? '', /noindex/);
  assert.ok(!urls.includes('https://www.karthikthyagarajan.com/notes/project/caladrius/raw'));
  const index = await fetch(`${base}/llms.txt`);
  assert.equal(index.status, 200, 'agent index remains reachable at its explicit URL');
  assert.match(index.headers.get('content-type') ?? '', /^text\/plain/);
});
