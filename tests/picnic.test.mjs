import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  isPicnicShareLink, parseHtmlContentToRecipe, isUsableRecipe, parseOpenGraph, parseUrlToRecipe,
  PICNIC_APP_ONLY_MESSAGE, picnicOpenGraphOnlyMessage,
} from '../src/services/recipeParserService';

// Saved responses of the page a Picnic share link redirects to (see tests/fixtures), no live calls
const fixture = (n) => readFileSync(`tests/fixtures/${n}.html`, 'utf8');
const URL_ = 'https://picnic.app/nl/go/9orb5sz';

test('picnic share links are recognised, other links are not', () => {
  assert.ok(isPicnicShareLink(URL_));
  assert.ok(isPicnicShareLink('https://picnic.app/en/go/abc123'));
  assert.ok(!isPicnicShareLink('https://picnic.app/nl/recepten/123'));
  assert.ok(!isPicnicShareLink('https://evil.example/nl/go/abc'));
  assert.ok(!isPicnicShareLink('https://picnic.app.evil.example/nl/go/abc'));
  assert.ok(!isPicnicShareLink('not a url'));
});

test('a picnic page with full data gives title, time, ingredients, steps and image', () => {
  const r = parseHtmlContentToRecipe(fixture('picnic-full'), URL_);
  assert.ok(isUsableRecipe(r));
  assert.equal(r.title, 'Quiche met broccoli, kaas en walnoten');
  assert.equal(r.cookTime, 60);
  assert.equal(r.ingredientSections[0].items.length, 11);
  assert.equal(r.ingredientSections[0].items[1].amount, 4);
  assert.equal(r.instructions.length, 4);
  assert.match(r.image, /^https:\/\/storefront-prod\.nl\.picnicinternational\.com\//);
});

test('open graph only: title and image are found, but it is not a usable recipe', () => {
  const html = fixture('picnic-og-only');
  const og = parseOpenGraph(html);
  assert.equal(og.title, 'Quiche met broccoli, kaas en walnoten');
  assert.match(og.image, /^https:\/\//);
  assert.ok(!isUsableRecipe(parseHtmlContentToRecipe(html, URL_)));
});

test('the app-only deeplink page has nothing usable', () => {
  const html = fixture('picnic-deeplink');
  assert.equal(parseOpenGraph(html), null);
  assert.ok(!isUsableRecipe(parseHtmlContentToRecipe(html, URL_)));
});

const withPage = async (html, fn) => {
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response(html, { status: 200 });
  try { return await fn(); } finally { globalThis.fetch = real; }
};

test('importing a picnic link: full data works, partial and empty pages give a clear error', async () => {
  const ok = await withPage(fixture('picnic-full'), () => parseUrlToRecipe(URL_));
  assert.equal(ok.recipe.instructions.length, 4);
  await withPage(fixture('picnic-og-only'), () =>
    assert.rejects(parseUrlToRecipe(URL_), { message: picnicOpenGraphOnlyMessage('Quiche met broccoli, kaas en walnoten') }));
  await withPage(fixture('picnic-deeplink'), () =>
    assert.rejects(parseUrlToRecipe(URL_), { message: PICNIC_APP_ONLY_MESSAGE }));
});
