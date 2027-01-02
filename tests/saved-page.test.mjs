import test from 'node:test';
import assert from 'node:assert/strict';
import { readSavedPage, SavedPageError, savedPageKindFromName, cleanSavedHtml } from '../src/services/savedPage';
import { parseHtmlContentToRecipe, isUsableRecipe } from '../src/services/recipeParserService';

// Small made-up pages, not copies of real ones
const LD = JSON.stringify({
  '@context': 'https://schema.org', '@type': 'Recipe', name: 'Tomatensoep',
  recipeIngredient: ['500 g tomaten', '1 ui', '1 l bouillon'],
  recipeInstructions: [{ '@type': 'HowToStep', text: 'Kook alles en pureer.' }],
});
const page = (extra = '', head = '') => `<!-- saved from url=(0034)https://example.com/soep -->
<!DOCTYPE html><html><head>${head}<title>Soep</title>
<script type="application/ld+json">${LD}</script>
<script>var x = "big script";</script><style>body{color:red}</style></head>
<body><svg><path d="M0"/></svg><img src="data:image/png;base64,${'A'.repeat(2000)}"><p>Soep</p>${extra}</body></html>`;

test('file types are told apart by name', () => {
  assert.equal(savedPageKindFromName('a.HTML'), 'html');
  assert.equal(savedPageKindFromName('a.htm'), 'html');
  assert.equal(savedPageKindFromName('a.mhtml'), 'mhtml');
  assert.equal(savedPageKindFromName('a.mht'), 'mhtml');
  assert.equal(savedPageKindFromName('a.pdf'), null);
});

test('an HTML file keeps the recipe data, drops scripts and pictures, and gives the source address', () => {
  for (const name of ['soep.html', 'soep.htm']) {
    const p = readSavedPage(page(), name);
    assert.equal(p.kind, 'html');
    assert.equal(p.sourceUrl, 'https://example.com/soep');
    assert.ok(!p.text.includes('big script') && !p.text.includes('AAAA') && !p.text.includes('color:red') && !p.text.includes('<svg'));
    const r = parseHtmlContentToRecipe(p.text, p.sourceUrl, false);
    assert.ok(isUsableRecipe(r));
    assert.equal(r.title, 'Tomatensoep');
    assert.equal(r.sourceUrl, 'https://example.com/soep');
  }
});

test('source address from canonical link or og:url when there is no saved-from comment', () => {
  const html = '<html><head><link rel="canonical" href="https://example.com/c?a=1&amp;b=2"></head><body><p>x</p></body></html>';
  assert.equal(readSavedPage(html, 'a.html').sourceUrl, 'https://example.com/c?a=1&b=2');
  const og = '<html><head><meta property="og:url" content="https://example.com/og"></head><body><p>x</p></body></html>';
  assert.equal(readSavedPage(og, 'a.html').sourceUrl, 'https://example.com/og');
  assert.equal(readSavedPage('<html><body><p>x</p></body></html>', 'a.html').sourceUrl, undefined);
});

test('a 5 MB page with pictures gets small', () => {
  const big = page(`<img src="data:image/jpeg;base64,${'B'.repeat(5_000_000)}"><script>${'z'.repeat(1_000_000)}</script>`);
  const p = readSavedPage(big, 'big.html');
  assert.ok(p.text.length < 50_000, String(p.text.length));
  assert.ok(isUsableRecipe(parseHtmlContentToRecipe(p.text, p.sourceUrl, false)));
});

test('a page that stays huge is cut down to JSON-LD and text', () => {
  const words = '<p>' + 'woord '.repeat(400_000) + '</p>';
  const out = cleanSavedHtml(page(words));
  assert.ok(out.length < 500_000);
  assert.ok(isUsableRecipe(parseHtmlContentToRecipe(out, undefined, false)));
});

test('an HTML page without recipe data gives nothing without the text fallback', () => {
  const menu = '<html><body>' + '<li>Ga naar de content</li>'.repeat(30) + '</body></html>';
  const p = readSavedPage(menu, 'menu.html');
  assert.equal(parseHtmlContentToRecipe(p.text, undefined, false), null);
});

const mhtml = (encoding, body, extra = '') => `From: <Saved by Blink>
Snapshot-Content-Location: https://example.com/mobiel
Subject: Soep
MIME-Version: 1.0
Content-Type: multipart/related; type="text/html"; boundary="----MultiPart_X"

------MultiPart_X
Content-Type: text/html; charset="utf-8"
Content-Transfer-Encoding: ${encoding}
Content-Location: https://example.com/other

${body}
------MultiPart_X
Content-Type: image/png
Content-Transfer-Encoding: base64
Content-Location: https://example.com/a.png

iVBORw0KGgo=
------MultiPart_X--
${extra}`;

const BODY = '<html><body><h1>Tomatensoep met crème</h1><ul><li>500 g tomaten</li><li>1 ui</li></ul><p>Kook alles een half uur en pureer de soep tot ze glad is.</p></body></html>';

test('MHTML: quoted-printable part is decoded as UTF-8, source from the snapshot header', () => {
  const qp = BODY.replace('crème', 'cr=C3=A8me').replace('<ul><li>500', '<ul><li>=\n500');
  const p = readSavedPage(mhtml('quoted-printable', qp), 'soep.mhtml');
  assert.equal(p.kind, 'mhtml');
  assert.equal(p.sourceUrl, 'https://example.com/mobiel');
  assert.match(p.text, /Tomatensoep met crème/);
  assert.match(p.text, /500 g tomaten/);
  assert.ok(!p.text.includes('iVBOR'));
});

test('MHTML: base64 part works and .mht too', () => {
  const b64 = Buffer.from(BODY, 'utf8').toString('base64').replace(/(.{76})/g, '$1\n');
  const p = readSavedPage(mhtml('base64', b64), 'soep.mht');
  assert.match(p.text, /Tomatensoep met crème/);
});

test('MHTML: page address falls back to the part location', () => {
  const raw = mhtml('7bit', BODY).replace('Snapshot-Content-Location: https://example.com/mobiel\n', '');
  assert.equal(readSavedPage(raw, 'a.mhtml').sourceUrl, 'https://example.com/other');
});

test('files that are too strange give a clear error', () => {
  const fails = (raw, name, re) => assert.throws(() => readSavedPage(raw, name), (e) => e instanceof SavedPageError && re.test(e.message));
  fails('%PDF-1.4 binary', 'a.pdf', /not a saved web page/);
  fails('   \n', 'a.html', /empty/);
  fails('just some words, no markup at all', 'a.html', /does not look like a web page/);
  fails('\u0000\u0001<div>\u0000', 'a.html', /does not look like a web page/);
  fails('garbage, no mime', 'a.mhtml', /Could not read|no text/);
  fails(mhtml('7bit', '<html></html>'), 'a.mhtml', /no text/);
  fails('From: x\nContent-Type: multipart/related; boundary="b"\n\n--b\nContent-Type: image/png\n\nabc\n--b--', 'a.mht', /Could not read/);
});
