import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHtmlContentToRecipe } from '../src/services/recipeParserService';

const fixture = (n) => readFileSync(`tests/fixtures/${n}.html`, 'utf8');
const names = (s) => s.items.map(i => i.name);

test('a heading before the second list of ingredients becomes its own part, repeated ingredient stays in both', () => {
  const r = parseHtmlContentToRecipe(fixture('parts-simple'), 'https://example.test/x');
  assert.equal(r.ingredientSections.length, 2);
  assert.equal(r.ingredientSections[0].title, 'Ingredients');
  assert.equal(r.ingredientSections[0].items.length, 4);
  assert.equal(r.ingredientSections[1].title, 'Saus');
  assert.equal(r.ingredientSections[1].items.length, 5);
  assert.match(r.ingredientSections[0].items[3].name, /sesamolie/);
  assert.match(r.ingredientSections[1].items[4].name, /sesamolie/);
  assert.match(r.ingredientSections[1].items[0].name, /sriracha/);
  // Kookstand and Tips are not parts
  assert.ok(!r.ingredientSections.some(s => /kookstand|tips/i.test(s.title)));
});

test('a WP Recipe Maker page with three parts gives three sections', () => {
  const r = parseHtmlContentToRecipe(fixture('parts-wprm'));
  assert.deepEqual(r.ingredientSections.map(s => s.title), ['Curry', 'Saus', 'Bijgerecht']);
  assert.deepEqual(r.ingredientSections.map(s => s.items.length), [2, 3, 1]);
  assert.equal(r.ingredientSections.flatMap(names).length, 6);
});

test('a recipe without parts stays one list', () => {
  const r = parseHtmlContentToRecipe(fixture('parts-none'));
  assert.equal(r.ingredientSections.length, 1);
  assert.equal(r.ingredientSections[0].title, 'Ingredients');
  assert.equal(r.ingredientSections[0].items.length, 3);
});

test('when the page does not match the list, the recipe stays one list', () => {
  const r = parseHtmlContentToRecipe(fixture('parts-mismatch'));
  assert.equal(r.ingredientSections.length, 1);
  assert.equal(r.ingredientSections[0].items.length, 4);
});

test('the real markup of leukerecepten.nl (quotes with ">" in attributes, far-away texts) gives two parts', () => {
  const r = parseHtmlContentToRecipe(fixture('parts-plain'), 'https://www.leukerecepten.nl/recepten/bibimbap-koreaans-rijstgerecht/');
  assert.deepEqual(r.ingredientSections.map(s => s.title), ['Ingredients', 'Saus']);
  assert.deepEqual(r.ingredientSections.map(s => s.items.length), [9, 8]);
});

test('the same page as saved by a browser (buttons, ads, empty items) gives the same two parts', () => {
  const r = parseHtmlContentToRecipe(fixture('parts-leuke-saved'), 'https://www.leukerecepten.nl/recepten/bibimbap-koreaans-rijstgerecht/');
  assert.deepEqual(r.ingredientSections.map(s => s.title), ['Ingredients', 'Saus']);
  assert.deepEqual(r.ingredientSections.map(s => s.items.length), [9, 8]);
  const all = r.ingredientSections.flatMap(names).join(' ');
  assert.ok(!/markeer|go-tan/i.test(all));
});
