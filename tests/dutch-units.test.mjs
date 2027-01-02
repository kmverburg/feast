import test from 'node:test';
import assert from 'node:assert/strict';
import { parseIngredientLine } from '../src/services/recipeParserService';
import { combineIngredients } from '../src/services/mealService';

const p = (line) => {
  const r = parseIngredientLine(line);
  return [r.amount, r.unit, r.name];
};

test('the lines from the ticket', () => {
  assert.deepEqual(p('4 eetlepels sojasaus'), [4, 'el', 'sojasaus']);
  assert.deepEqual(p('300 gr rijst'), [300, 'g', 'rijst']);
  assert.deepEqual(p('1,5 kg aardappelen'), [1.5, 'kg', 'aardappelen']);
  assert.deepEqual(p('2 teentjes knoflook'), [2, 'teentjes', 'knoflook']);
  assert.deepEqual(p('zonnebloemolie om in te bakken'), [0, '', 'zonnebloemolie om in te bakken']);
});

test('all Dutch units, singular and plural, with full stop and without space', () => {
  const units = {
    eetlepel: 'el', eetlepels: 'el', el: 'el', 'el.': 'el', theelepel: 'tl', theelepels: 'tl', tl: 'tl', 'tl.': 'tl',
    gram: 'g', gr: 'g', g: 'g', 'gr.': 'g', kilo: 'kg', kg: 'kg', ml: 'ml', dl: 'dl', cl: 'cl', liter: 'liter', l: 'l',
    teen: 'teen', teentje: 'teentje', teentjes: 'teentjes', blik: 'blik', blikje: 'blikje', blikjes: 'blikjes', blikken: 'blikken',
    snuf: 'snuf', snufje: 'snufje', snufjes: 'snufjes', plak: 'plak', plakje: 'plakje', plakjes: 'plakjes', plakken: 'plakken',
    bos: 'bos', bosje: 'bosje', bosjes: 'bosjes', takje: 'takje', takjes: 'takjes', blaadje: 'blaadje', blaadjes: 'blaadjes',
    zakje: 'zakje', zakjes: 'zakjes', stuk: 'stuk', stuks: 'stuks', kopje: 'kopje', kopjes: 'kopjes',
  };
  for (const [word, unit] of Object.entries(units)) {
    assert.deepEqual(p(`3 ${word} basilicum`), [3, unit, 'basilicum'], word);
  }
  assert.deepEqual(p('300gr rijst'), [300, 'g', 'rijst']);
  assert.deepEqual(p('2el sojasaus'), [2, 'el', 'sojasaus']);
  assert.deepEqual(p('2 el. sojasaus'), [2, 'el', 'sojasaus']);
});

test('comma amounts, fractions and ranges', () => {
  assert.deepEqual(p('½ el sojasaus'), [0.5, 'el', 'sojasaus']);
  assert.deepEqual(p('1 ½ el sojasaus'), [1.5, 'el', 'sojasaus']);
  assert.deepEqual(p('1½ el sojasaus'), [1.5, 'el', 'sojasaus']);
  assert.deepEqual(p('2-3 eetlepels sojasaus'), [3, 'el', 'sojasaus']);
  assert.deepEqual(p('2-3 el sojasaus'), [3, 'el', 'sojasaus']);
  assert.deepEqual(p('0,5 l melk'), [0.5, 'l', 'melk']);
});

test('spoons stay spoons', () => {
  assert.deepEqual(p('2 tl kaneel'), [2, 'tl', 'kaneel']);
  assert.equal(parseIngredientLine('2 el olie').unit, 'el');
});

test('lines without an amount get no amount', () => {
  assert.deepEqual(p('zout naar smaak'), [0, '', 'zout naar smaak']);
  assert.deepEqual(p('Snufje zout'), [1, 'snufje', 'zout']);
  assert.equal(parseIngredientLine('Whipped cream').amount, 0);
});

test('words that only look like a unit stay in the name', () => {
  assert.deepEqual(p('4 elstar appels'), [4, '', 'elstar appels']);
  assert.deepEqual(p('2 blikgroenten'), [2, '', 'blikgroenten']);
  assert.deepEqual(p('2 grote uien'), [2, '', 'grote uien']);
  assert.deepEqual(p('2 tlsomething'), [2, '', 'tlsomething']);
});

test('a comma that is not part of a number separates the note', () => {
  const r = parseIngredientLine('2 uien, gesnipperd');
  assert.deepEqual([r.amount, r.unit, r.name, r.notes], [2, '', 'uien', 'gesnipperd']);
});

test('English lines are read as before', () => {
  assert.deepEqual(p('2 cups flour'), [250, 'g', 'flour']);
  assert.deepEqual(p('3 cloves garlic'), [3, 'cloves', 'garlic']);
  assert.deepEqual(p('1 1/2 tsp salt'), [8, 'ml', 'salt']);
  assert.deepEqual(p('2-3 cloves garlic'), [3, 'cloves', 'garlic']);
  assert.deepEqual(p('1/2 to 3/4 lb beef'), [Math.round(0.75 * 453.59), 'g', 'beef']);
});

test('Dutch and English spoons merge in the shopping list', () => {
  const mk = (id, line, servings = 2) => ({
    id, title: id, servings, ingredientSections: [{ title: '', items: [parseIngredientLine(line)] }],
  });
  const recipes = [mk('a', '4 eetlepels sojasaus'), mk('b', '2 el sojasaus')];
  const meals = [{ recipes: [{ recipeId: 'a', servings: 2 }, { recipeId: 'b', servings: 2 }] }];
  const out = combineIngredients(meals, recipes);
  assert.equal(out.length, 1);
  assert.equal(out[0].amount, 6);
  assert.equal(out[0].unit, 'el');
});
