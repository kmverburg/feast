import test from 'node:test';
import assert from 'node:assert/strict';
import { shareHtml } from '../worker/share.js';

test('share page has Open Graph tags, escaped, and redirects to the recipe', () => {
  const h = shareHtml({ title: 'Soup "X" <b>', description: 'Warm', image: '/api/image/abc' }, 'https://f.example', 'r1');
  assert.match(h, /og:title" content="Soup &quot;X&quot; &lt;b&gt;"/);
  assert.match(h, /og:image" content="https:\/\/f\.example\/api\/image\/abc"/);
  assert.match(h, /url=https:\/\/f\.example\/#\/recipe\/r1/);
});

test('share page without image or recipe still works', () => {
  const h = shareHtml(null, 'https://f.example', 'x');
  assert.ok(!h.includes('og:image'));
  assert.match(h, /og:title" content="Feast"/);
});
