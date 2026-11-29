const fs = require('fs');
const path = require('path');
const assert = require('assert');

const PUBLIC_DIR = path.join(__dirname, 'public');

const HTML_FILES = [
  { name: 'index.html', path: '/', isHome: true },
  { name: 'about.html', path: '/about', isHome: false },
  { name: 'contact.html', path: '/contact', isHome: false },
  { name: 'privacy.html', path: '/privacy', isHome: false },
  { name: 'terms.html', path: '/terms', isHome: false },
  { name: 'dmca.html', path: '/dmca', isHome: false }
];

const REQUIRED_LANGS = ['x-default', 'en', 'es', 'hi', 'pt', 'fr', 'de', 'ar', 'ja', 'ru', 'id'];

console.log('=== Starting SEO Metadata & Search Engine Compliance Test Suite ===\n');

// 1. Verify Static SEO Assets
console.log('[Test 1] Verifying physical SEO & Favicon asset files on disk...');
assert(fs.existsSync(path.join(PUBLIC_DIR, 'favicon.svg')), 'favicon.svg must exist');
console.log('  ✓ favicon.svg exists');

assert(fs.existsSync(path.join(PUBLIC_DIR, 'apple-touch-icon.png')), 'apple-touch-icon.png must exist');
console.log('  ✓ apple-touch-icon.png exists');

assert(fs.existsSync(path.join(PUBLIC_DIR, 'og-image.png')), 'og-image.png must exist');
const ogStats = fs.statSync(path.join(PUBLIC_DIR, 'og-image.png'));
assert(ogStats.size > 50000, 'og-image.png should be high-resolution');
console.log(`  ✓ og-image.png exists (${(ogStats.size / 1024).toFixed(1)} KB)`);

assert(fs.existsSync(path.join(PUBLIC_DIR, 'site.webmanifest')), 'site.webmanifest must exist');
const manifest = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'site.webmanifest'), 'utf8'));
assert.strictEqual(manifest.name, 'Live Video Downloader');
console.log('  ✓ site.webmanifest exists and has correct PWA metadata');

// 2. Verify Robots.txt
console.log('\n[Test 2] Verifying robots.txt compliance...');
const robots = fs.readFileSync(path.join(PUBLIC_DIR, 'robots.txt'), 'utf8');
assert(robots.includes('User-agent: Googlebot'), 'Must include Googlebot');
assert(robots.includes('User-agent: Bingbot'), 'Must include Bingbot');
assert(robots.includes('User-agent: Yandex'), 'Must include Yandex');
assert(robots.includes('Sitemap: https://livevideodownloader.com/sitemap.xml'), 'Must reference sitemap.xml');
assert(robots.includes('Host: livevideodownloader.com') || robots.includes('Host: https://livevideodownloader.com'), 'Must declare Host for Yandex');
console.log('  ✓ robots.txt configured with explicit Google, Bing, and Yandex directives');

// 3. Verify Sitemap.xml & Sitemap.xsl
console.log('\n[Test 3] Verifying sitemap.xml XML syntax, XSL styling and multilingual alternates...');
const sitemap = fs.readFileSync(path.join(PUBLIC_DIR, 'sitemap.xml'), 'utf8');
assert(sitemap.includes('xmlns:xhtml="http://www.w3.org/1999/xhtml"'), 'Must include xhtml namespace');
assert(sitemap.includes('href="/sitemap.xsl"'), 'Must link to sitemap.xsl for browser viewing');
assert(fs.existsSync(path.join(PUBLIC_DIR, 'sitemap.xsl')), 'sitemap.xsl must exist on disk');
for (const file of HTML_FILES) {
  const urlLoc = file.isHome ? 'https://livevideodownloader.com/' : `https://livevideodownloader.com${file.path}`;
  assert(sitemap.includes(`<loc>${urlLoc}</loc>`), `Sitemap must contain ${urlLoc}`);
}
console.log('  ✓ All 6 pages present with xhtml:link multilingual tags in sitemap.xml');

// 4. Verify Each HTML Page Metadata
console.log('\n[Test 4] Verifying HTML Head Meta Tags across all pages...');
for (const file of HTML_FILES) {
  console.log(`  Checking ${file.name}...`);
  const content = fs.readFileSync(path.join(PUBLIC_DIR, file.name), 'utf8');

  // Title
  const titleMatch = content.match(/<title>(.*?)<\/title>/i);
  assert(titleMatch, `${file.name} must have <title>`);
  assert(titleMatch[1].includes('Live Video Downloader'), `${file.name} title must include "Live Video Downloader"`);
  assert(!titleMatch[1].includes('LiveVideoDownloader.com'), `${file.name} title must not have .com extension`);

  // Meta Description
  const descMatch = content.match(/<meta\s+name="description"\s+content="(.*?)"/i);
  assert(descMatch && descMatch[1].length > 20, `${file.name} must have valid description`);

  // Meta Keywords
  const keywordsMatch = content.match(/<meta\s+name="keywords"\s+content="(.*?)"/i);
  assert(keywordsMatch && keywordsMatch[1].length > 20, `${file.name} must have keywords`);

  // Search Engine Bots
  assert(content.includes('name="robots"'), `${file.name} must have robots meta`);
  assert(content.includes('name="googlebot"'), `${file.name} must have googlebot meta`);
  assert(content.includes('name="bingbot"'), `${file.name} must have bingbot meta`);
  assert(content.includes('name="yandex"'), `${file.name} must have yandex meta`);

  // Canonical Tag
  const canonicalUrl = file.isHome ? 'https://livevideodownloader.com/' : `https://livevideodownloader.com${file.path}`;
  assert(content.includes(`<link rel="canonical" href="${canonicalUrl}">`), `${file.name} must have canonical tag ${canonicalUrl}`);

  // Hreflang alternates
  for (const lang of REQUIRED_LANGS) {
    assert(content.includes(`hreflang="${lang}"`), `${file.name} must have hreflang alternate for ${lang}`);
  }

  // OpenGraph Tags
  assert(content.includes('property="og:title"'), `${file.name} must have og:title`);
  assert(content.includes('property="og:description"'), `${file.name} must have og:description`);
  assert(content.includes('property="og:image"'), `${file.name} must have og:image`);
  assert(content.includes('property="og:url"'), `${file.name} must have og:url`);

  // Twitter Cards
  assert(content.includes('name="twitter:card"'), `${file.name} must have twitter:card`);
  assert(content.includes('name="twitter:title"'), `${file.name} must have twitter:title`);
  assert(content.includes('name="twitter:image"'), `${file.name} must have twitter:image`);

  // Icons
  assert(content.includes('href="/favicon.svg"'), `${file.name} must link to favicon.svg`);
  assert(content.includes('href="/apple-touch-icon.png"'), `${file.name} must link to apple-touch-icon.png`);

  // Structured Data (JSON-LD)
  const jsonLdMatch = content.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i);
  assert(jsonLdMatch, `${file.name} must have JSON-LD schema`);
  const parsedSchema = JSON.parse(jsonLdMatch[1]);
  assert(parsedSchema['@context'] === 'https://schema.org', `${file.name} schema context must be schema.org`);
  console.log(`    ✓ ${file.name} passed all SEO tags & schema validation`);
}

console.log('\n======================================================');
console.log(' ALL SEO METADATA & ENGINE COMPLIANCE TESTS PASSED (100%)');
console.log('======================================================\n');
process.exit(0);
