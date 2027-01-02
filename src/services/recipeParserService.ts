import { Recipe, IngredientSection, IngredientItem, InstructionStep } from '../types/recipe';
import { convertCupToMetric, parsePureMetricIngredient, convertFahrenheitToCelsiusInText } from './unitConverterService';

export function decodeHtmlEntities(str: string): string {
  if (!str) return '';
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&#8217;/g, "'")
    .replace(/&#8211;/g, "-")
    .replace(/&#8212;/g, "-")
    .replace(/&frasl;/g, '/')
    .replace(/½/g, ' 1/2 ')
    .replace(/⅓/g, ' 1/3 ')
    .replace(/⅔/g, ' 2/3 ')
    .replace(/¼/g, ' 1/4 ')
    .replace(/¾/g, ' 3/4 ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseIsoDuration(duration: string): number {
  if (!duration) return 0;
  const match = duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?/);
  if (!match) return 0;
  const hours = parseInt(match[1] || '0', 10);
  const minutes = parseInt(match[2] || '0', 10);
  return hours * 60 + minutes;
}

// Helper to parse single ingredient line into quantity, unit, name, notes (100% Metric)
export function parseIngredientLine(line: string): IngredientItem {
  const result = parsePureMetricIngredient(line);
  return {
    id: `ing-parsed-${Math.random().toString(36).substr(2, 9)}`,
    amount: result.amount,
    unit: result.unit,
    name: result.name,
    notes: result.notes
  };
}

// Extract all text steps recursively from Schema.org recipeInstructions (handles HowToSection / HowToStep nested objects)
function extractInstructionSteps(rawInstructions: any[]): InstructionStep[] {
  const stepTexts: string[] = [];

  function recurse(item: any) {
    if (!item) return;

    if (typeof item === 'string') {
      const clean = convertFahrenheitToCelsiusInText(decodeHtmlEntities(item));
      if (clean.length > 2) stepTexts.push(clean);
      return;
    }

    if (Array.isArray(item)) {
      item.forEach(recurse);
      return;
    }

    // Handles HowToSection with itemListElement
    if (item['@type'] === 'HowToSection' || Array.isArray(item.itemListElement)) {
      if (item.itemListElement) {
        recurse(item.itemListElement);
      }
      return;
    }

    // Handles HowToStep
    const textVal = item.text || item.name || item.description || '';
    if (typeof textVal === 'string') {
      const clean = convertFahrenheitToCelsiusInText(decodeHtmlEntities(textVal));
      if (clean.length > 2) stepTexts.push(clean);
    }
  }

  recurse(rawInstructions);

  return stepTexts.map((text, idx) => {
    // Detect timers (e.g. "Bake for 15 minutes", "Rest for 60 minutes")
    let timerMinutes: number | undefined = undefined;
    const timerMatch = text.match(/(?:bake|cook|boil|simmer|roast|rest|chill|leave|rise|heat)\s+(?:for\s+)?(\d+)\s*(?:min|mins|minutes|hour|hours)/i);
    if (timerMatch) {
      const val = parseInt(timerMatch[1], 10);
      timerMinutes = text.toLowerCase().includes('hour') ? val * 60 : val;
    }

    return {
      id: `st-parsed-${idx + 1}`,
      stepNumber: idx + 1,
      text,
      timerMinutes
    };
  });
}

// Parse structured raw text (from a text paste) into sections and steps
export function parseRawTextToRecipe(text: string): Partial<Recipe> {
  const lines = text.split('\n').map(l => decodeHtmlEntities(l)).filter(Boolean);
  
  let title = 'Imported Recipe';
  let description = '';
  let servings = 4;
  let prepTime = 15;
  let cookTime = 25;
  
  const ingredientSections: IngredientSection[] = [];
  let currentSection: IngredientSection = {
    id: 'sec-main',
    title: 'Ingredients',
    items: []
  };

  const instructions: InstructionStep[] = [];
  let isParsingInstructions = false;
  let stepCounter = 1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Detect title from first non-empty line
    if (i === 0 && line.length < 90 && !line.match(/ingredient|instruction|method|step|servings/i)) {
      title = line;
      continue;
    }

    // Detect servings
    const servingsMatch = line.match(/(?:serves|servings|yield|portions):\s*(\d+)/i);
    if (servingsMatch) {
      servings = parseInt(servingsMatch[1], 10);
      continue;
    }

    // Detect times
    const timeMatch = line.match(/(?:prep|cook|total)\s*time:\s*(\d+)\s*(?:min|mins|minutes)?/i);
    if (timeMatch) {
      const timeVal = parseInt(timeMatch[1], 10);
      if (line.toLowerCase().includes('prep')) prepTime = timeVal;
      else cookTime = timeVal;
      continue;
    }

    // Detect Section Header for Ingredients
    const isSectionHeader = line.match(/^(?:for the|for|part\s*\d+:?|section\s*\d+:?|[\w\s]+ingredients?:?)$/i) ||
                           (line.endsWith(':') && !line.match(/prep|cook|servings|instructions|steps|method/i));
    
    if (isSectionHeader && !isParsingInstructions) {
      if (currentSection.items.length > 0) {
        ingredientSections.push(currentSection);
      }
      currentSection = {
        id: `sec-${Math.random().toString(36).substr(2, 7)}`,
        title: line.replace(':', '').trim(),
        items: []
      };
      continue;
    }

    // Detect transition to instructions/method
    if (line.match(/^(?:instructions|method|directions|steps|preparation):?/i)) {
      isParsingInstructions = true;
      if (currentSection.items.length > 0) {
        ingredientSections.push(currentSection);
      }
      continue;
    }

    if (isParsingInstructions) {
      const stepText = line.replace(/^(?:\d+[\.\)]|step\s*\d+:?)\s*/i, '').trim();
      if (stepText.length > 3) {
        let timerMinutes: number | undefined = undefined;
        const timerMatch = stepText.match(/(?:bake|cook|boil|simmer|roast|rest|chill|leave)\s+(?:for\s+)?(\d+)\s*(?:min|mins|minutes)/i);
        if (timerMatch) {
          timerMinutes = parseInt(timerMatch[1], 10);
        }

        instructions.push({
          id: `st-parsed-${stepCounter}`,
          stepNumber: stepCounter++,
          text: stepText,
          timerMinutes
        });
      }
    } else {
      if (line.length > 2) {
        currentSection.items.push(parseIngredientLine(line));
      }
    }
  }

  if (currentSection.items.length > 0 && !ingredientSections.includes(currentSection)) {
    ingredientSections.push(currentSection);
  }

  if (ingredientSections.length === 0) {
    ingredientSections.push({
      id: 'sec-default',
      title: 'Ingredients',
      items: [
        { id: 'ing-1', amount: 1, unit: 'tbsp', name: 'Sample Ingredient' }
      ]
    });
  }

  if (instructions.length === 0) {
    instructions.push({
      id: 'st-1',
      stepNumber: 1,
      text: 'Follow cooking instructions as per recipe source.'
    });
  }

  return {
    title,
    description,
    servings,
    prepTime,
    cookTime,
    ingredientSections,
    instructions,
    category: 'Main',
    tags: ['Imported'],
    image: 'https://images.unsplash.com/photo-1495521821757-a1efb6729352?auto=format&fit=crop&w=1000&q=80'
  };
}

// Headings that are never a part of a recipe (page furniture, or the list's own title)
const NOT_A_PART = /^(?:ingredi[eë]nt(?:en|s)?|instructions?|bereiding(?:swijze)?|method|directions?|kookstand|cook mode|tips?|notes?|notities|opmerkingen|related.*|gerelateerd.*|equipment|benodigdheden|nutrition.*|voedingswaarden?)$/i;

// A tag, where quoted attribute values may contain ">" (Alpine.js: x-init="() => a = b")
const TAG_SRC = `<\\/?[a-zA-Z!][^\\s>/]*(?:[^>"']|"[^"]*"|'[^']*')*>`;
const stripTags = (s: string) => s.replace(new RegExp(TAG_SRC, 'g'), ' ');
// Text that is not part of an item: buttons (with screen-reader texts), scripts, icons
const dropNoise = (s: string) => s.replace(/<(button|script|style|svg|noscript)\b[\s\S]*?<\/\1>/gi, ' ');

const normIng = (s: string) => decodeHtmlEntities(stripTags(dropNoise(s))).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

// A page item matches an ingredient when it equals it, or starts with it and only a short extra text
// (a brand name from an ad) follows.
const itemMatches = (item: string, want: string) =>
  item === want || (want.length >= 6 && item.startsWith(want) && item.length - want.length <= 20);

// The JSON-LD list of a recipe has no headings, but the page does (WP Recipe Maker, Tasty Recipes, plain
// "<p>Sauce:</p><ul>"). Find the page's list items that equal the ingredients, in order, and read the heading
// that stands before each group. Returns the size of every group (and its title), or null when the page
// doesn't clearly match the list, or has no parts: then the recipe stays one list.
export function findIngredientGroups(html: string, ingredients: string[]): { title: string | null; count: number }[] | null {
  if (ingredients.length < 2) return null;
  const want = ingredients.map(normIng);
  if (want.some(w => !w)) return null;

  const allLis: { start: number; end: number; text: string }[] = [];
  const liRe = new RegExp(`<li\\b(?:[^>"']|"[^"]*"|'[^']*')*>([\\s\\S]*?)<\\/li>`, 'gi');
  let m: RegExpExecArray | null;
  while ((m = liRe.exec(html)) !== null) allLis.push({ start: m.index, end: m.index + m[0].length, text: normIng(m[1]) });
  // Empty items (spacers) are ignored when matching
  const lis = allLis.filter(l => l.text);

  // Possible headings: a short block with only text (and bold/italic) in it, outside any list item
  const cands: { start: number; end: number; text: string }[] = [];
  const attrs = `(?:[^>"']|"[^"]*"|'[^']*')*`;
  const hRe = new RegExp(`<(h[1-6]|p|div|strong|b|span|dt|legend)\\b${attrs}>((?:[^<]|<\\/?(?:strong|b|em|i|u|span)\\b${attrs}>)*)<\\/\\1>`, 'gi');
  while ((m = hRe.exec(html)) !== null) {
    const text = decodeHtmlEntities(stripTags(m[2])).replace(/\s+/g, ' ').trim();
    if (!text || text.length > 60) continue;
    const start = m.index, end = start + m[0].length;
    if (allLis.some(l => start >= l.start && start < l.end)) continue;
    if (cands.some(c => start >= c.start && end <= c.end)) continue;
    cands.push({ start, end, text });
  }

  // A run of list items that is the full ingredient list, in order (the same ingredient may come twice)
  for (let s = 0; s + want.length <= lis.length; s++) {
    if (!want.every((w, k) => itemMatches(lis[s + k].text, w))) continue;
    const between = (a: number, b: number) => cands.filter(c => c.start >= a && c.end <= b);
    const groups: { title: string | null; count: number }[] = [];
    // Heading of the first list: the text block directly before its <ul>/<ol>, not one further up the page
    let firstTitle: string | null = null;
    const listOpen = html.slice(0, lis[s].start).search(/<(?:ul|ol)\b(?:[^>"']|"[^"]*"|'[^']*')*>(?:\s|<li\b[^>]*>\s*<\/li>)*$/i);
    if (listOpen >= 0) {
      const first = cands.find(c => c.end <= listOpen && /^\s*$/.test(html.slice(c.end, listOpen)));
      if (first) firstTitle = first.text.replace(/\s*:$/, '').trim();
    }
    if (firstTitle && NOT_A_PART.test(firstTitle)) firstTitle = null;
    let cur = { title: firstTitle, count: 0 };
    groups.push(cur);
    for (let k = 0; k < want.length; k++) {
      if (k > 0) {
        const mid = between(lis[s + k - 1].end, lis[s + k].start);
        if (mid.length > 1) return null; // unclear
        if (mid.length === 1) {
          const title = mid[0].text.replace(/\s*:$/, '').trim();
          if (!title || NOT_A_PART.test(title)) return null;
          cur = { title, count: 0 };
          groups.push(cur);
        }
      }
      cur.count++;
    }
    if (groups.length < 2) return null;
    return groups;
  }
  return null;
}

// Extract Recipe JSON object from HTML string (finds Schema.org JSON-LD or Microdata)
// Visible text of an HTML page: no scripts, styles or markup, one block per line.
export function htmlToText(html: string): string {
  const stripped = html
    .replace(/<(script|style|noscript|head|svg)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|li|ul|ol|h[1-6]|tr|section|article)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, ' ');
  return stripped
    .split('\n')
    .map((line) => decodeHtmlEntities(line))
    .filter(Boolean)
    .join('\n');
}

// Bot-protection and error pages that come back instead of the real recipe page.
const BLOCKED_PAGE = /just a moment|checking your browser|verify you are human|enable javascript and cookies|attention required|access denied|captcha|403 forbidden|error 403|cf-chl|ddos protection/i;

export function looksLikeBlockedPage(text: string): boolean {
  const head = text.slice(0, 3000);
  return BLOCKED_PAGE.test(head) && text.length < 20000;
}

// A parse result is only worth showing when it holds real recipe content, not placeholders.
export function isUsableRecipe(r: Partial<Recipe> | null | undefined): r is Partial<Recipe> {
  if (!r) return false;
  const items = (r.ingredientSections || []).flatMap((sec) => sec.items).filter((i) => i.name !== 'See source recipe' && i.name !== 'Sample Ingredient');
  const steps = (r.instructions || []).filter((st) => !/^Follow (cooking )?instructions as per recipe source/.test(st.text));
  return items.length >= 2 && !looksLikeBlockedPage(`${r.title || ''}`) && (steps.length >= 1 || items.length >= 4);
}

/** Pull a schema.org Recipe object (as JSON text) out of Next.js streamed page data, if the page has one. */
export function extractStreamedRecipeJson(html: string): string | null {
  if (!html.includes('__next_f')) return null;
  let flight = '';
  const pushRegex = /self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g;
  let m: RegExpExecArray | null;
  while ((m = pushRegex.exec(html)) !== null) {
    try { flight += JSON.parse(m[1]); } catch { /* skip a chunk we can't read */ }
  }
  const start = flight.search(/\{"@context":"https:\/\/schema\.org","@type":"Recipe"/);
  if (start < 0) return null;
  // walk to the matching closing brace, skipping braces inside strings
  let depth = 0, inStr = false;
  for (let i = start; i < flight.length; i++) {
    const c = flight[i];
    if (inStr) {
      if (c === '\\') i++;
      else if (c === '"') inStr = false;
    } else if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return flight.slice(start, i + 1);
  }
  return null;
}

/** picnic.app/<lang>/go/<code>: a share link from the Picnic app. */
export function isPicnicShareLink(url: string): boolean {
  try {
    const u = new URL(url.trim());
    return /^(www\.)?picnic\.app$/i.test(u.hostname) && /^\/[a-z]{2}(-[a-z]{2})?\/go\/[^/]+/i.test(u.pathname);
  } catch {
    return false;
  }
}

/** Open Graph title and image of a page (null when it has no usable title). */
export function parseOpenGraph(html: string): { title: string; image?: string } | null {
  const og = (prop: string): string | undefined => {
    for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
      if (new RegExp(`(?:property|name)=["']${prop}["']`, 'i').test(tag)) {
        const c = tag.match(/content=("([^"]*)"|'([^']*)')/i);
        if (c) return decodeHtmlEntities(c[2] ?? c[3] ?? '').trim();
      }
    }
    return undefined;
  };
  const title = (og('og:title') || '').replace(/\s*\|\s*(Koken Met Picnic|Picnic[^|]*)$/i, '').trim();
  if (!title || /^deeplink$/i.test(title)) return null;
  return { title, image: og('og:image') || undefined };
}

export const PICNIC_APP_ONLY_MESSAGE =
  'Picnic only shares this recipe inside the app. Open it there, copy the text, and paste it here (the "Paste HTML / Text" tab).';

export function picnicOpenGraphOnlyMessage(title: string): string {
  return `Picnic only shared the title ("${title}") and picture of this recipe, not the ingredients and steps. Open it in the Picnic app, copy the text, and paste it in the "Paste HTML / Text" tab. Nothing was saved.`;
}

export function parseHtmlContentToRecipe(htmlContent: string, sourceUrl?: string, textFallback = true): Partial<Recipe> | null {
  try {
    // Unwrap JSON wrapper if proxy returned { contents: "<html>..." }
    if (htmlContent.trim().startsWith('{') && htmlContent.includes('"contents":')) {
      try {
        const parsedObj = JSON.parse(htmlContent);
        if (parsedObj.contents && typeof parsedObj.contents === 'string') {
          htmlContent = parsedObj.contents;
        }
      } catch (e) {}
    }

    // 1. Search for <script type="application/ld+json"> script tags
    // Attributes may follow type=... (e.g. Yoast adds class="yoast-schema-graph")
    const ldScriptRegex = /<script[^>]*type=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
    let match: RegExpExecArray | null;

    const ldBlocks: string[] = [];
    while ((match = ldScriptRegex.exec(htmlContent)) !== null) ldBlocks.push(match[1]);
    // Next.js sites (Picnic) stream the JSON-LD inside self.__next_f.push([1,"..."]) instead of a script tag
    const streamed = extractStreamedRecipeJson(htmlContent);
    if (streamed) ldBlocks.push(streamed);

    for (const block of ldBlocks) {
      let jsonStr = block.trim();
      try {
        // Sanitize control characters that break JSON.parse
        jsonStr = jsonStr.replace(/[\u0000-\u001F]+/g, ' ');
        const parsedJson = JSON.parse(jsonStr);

        // Helper to find Recipe object inside JSON-LD graph or array
        const findRecipeObj = (obj: any): any => {
          if (!obj) return null;
          if (Array.isArray(obj)) {
            for (const item of obj) {
              const res = findRecipeObj(item);
              if (res) return res;
            }
            return null;
          }
          if (obj['@type'] === 'Recipe' || (Array.isArray(obj['@type']) && obj['@type'].includes('Recipe'))) {
            return obj;
          }
          if (obj['@graph']) {
            return findRecipeObj(obj['@graph']);
          }
          return null;
        };

        const recipeObj = findRecipeObj(parsedJson);

        if (recipeObj) {
          const title = decodeHtmlEntities(recipeObj.name || 'Imported Recipe');
          const description = decodeHtmlEntities(recipeObj.description || '');
          
          let servings = 4;
          if (recipeObj.recipeYield) {
            const rawYield = Array.isArray(recipeObj.recipeYield) ? recipeObj.recipeYield[0] : (recipeObj.recipeYield.value || recipeObj.recipeYield);
            const yMatch = String(rawYield).match(/\d+/);
            if (yMatch) servings = parseInt(yMatch[0], 10);
          }

          let prepTime = parseIsoDuration(recipeObj.prepTime) || 15;
          let cookTime = parseIsoDuration(recipeObj.cookTime) || 20;
          const totalTime = parseIsoDuration(recipeObj.totalTime);
          if (totalTime && !recipeObj.prepTime && !recipeObj.cookTime) { prepTime = 0; cookTime = totalTime; }

          let image = 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=1000&q=80';
          if (recipeObj.image) {
            if (typeof recipeObj.image === 'string') image = recipeObj.image;
            else if (Array.isArray(recipeObj.image)) image = typeof recipeObj.image[0] === 'string' ? recipeObj.image[0] : (recipeObj.image[0]?.url || image);
            else if (recipeObj.image.url) image = recipeObj.image.url;
          }

          // Parse Ingredients into Sections / Parts
          const rawIngredients: string[] = recipeObj.recipeIngredient || [];
          const ingredientSections: IngredientSection[] = [];
          let currentSection: IngredientSection = {
            id: 'sec-1',
            title: 'Ingredients',
            items: []
          };

          // Parts that only the page shows (JSON-LD has no headings): only when the list has none itself
          const hasOwnHeadings = rawIngredients.some(s => {
            const c = decodeHtmlEntities(s);
            return c.endsWith(':') || c.toLowerCase().startsWith('for the') || c.toLowerCase().startsWith('part');
          });
          const groups = hasOwnHeadings ? null : findIngredientGroups(htmlContent, rawIngredients.map(decodeHtmlEntities));
          if (groups) {
            let at = 0;
            groups.forEach((g, gi) => {
              ingredientSections.push({
                id: gi === 0 ? 'sec-1' : `sec-${Math.random().toString(36).substr(2, 6)}`,
                title: g.title || 'Ingredients',
                items: rawIngredients.slice(at, at + g.count).map(s => parseIngredientLine(decodeHtmlEntities(s)))
              });
              at += g.count;
            });
            rawIngredients.length = 0;
          }

          rawIngredients.forEach((ingStr) => {
            const cleanIng = decodeHtmlEntities(ingStr);
            if (cleanIng.endsWith(':') || cleanIng.toLowerCase().startsWith('for the') || cleanIng.toLowerCase().startsWith('part')) {
              if (currentSection.items.length > 0) ingredientSections.push(currentSection);
              currentSection = {
                id: `sec-${Math.random().toString(36).substr(2, 6)}`,
                title: cleanIng.replace(':', '').trim(),
                items: []
              };
            } else {
              currentSection.items.push(parseIngredientLine(cleanIng));
            }
          });

          if (currentSection.items.length > 0 && !ingredientSections.includes(currentSection)) {
            ingredientSections.push(currentSection);
          }

          // Parse Instructions recursively
          const instructions = extractInstructionSteps(recipeObj.recipeInstructions || []);

          return {
            title,
            description,
            servings,
            prepTime,
            cookTime,
            image,
            sourceUrl,
            ingredientSections,
            instructions: instructions.length > 0 ? instructions : [
              { id: 'st-1', stepNumber: 1, text: 'Follow instructions as per recipe source.' }
            ],
            category: 'Main',
            tags: ['Web Import']
          };
        }
      } catch (err) {
        // Skip invalid JSON block
      }
    }

    // 2. Text fallback if there was no usable JSON-LD: scan the visible text, not the page source
    return textFallback ? parseRawTextToRecipe(htmlToText(htmlContent)) : null;
  } catch (error) {
    console.error('HTML parsing error:', error);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Jina AI Markdown Parser – parses the clean markdown returned by r.jina.ai
// ---------------------------------------------------------------------------
function parseJinaMarkdownToRecipe(markdown: string, sourceUrl?: string): Partial<Recipe> | null {
  const lines = markdown.split('\n').map(l => l.trim()).filter(Boolean);

  // Title
  let title = 'Imported Recipe';
  for (const l of lines) {
    const m = l.match(/^Title:\s*(.+)/i);
    if (m) { title = m[1].trim(); break; }
    if (l.startsWith('# ')) { title = l.replace(/^#+\s*/, '').trim(); break; }
  }

  // Description (block after ### Description heading)
  let description = '';
  const descIdx = lines.findIndex(l => /^#+\s*description/i.test(l));
  if (descIdx !== -1 && lines[descIdx + 1]) {
    description = lines[descIdx + 1].replace(/[_*]/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').trim();
  }

  // First image
  let image = 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=1000&q=80';
  for (const l of lines) {
    const m = l.match(/!\[[^\]]*\]\((https?:\/\/[^)]+)\)/);
    if (m) { image = m[1]; break; }
  }

  // Times / servings from full text
  let servings = 4;
  let prepTime = 15;
  let cookTime = 25;
  const fullText = lines.join(' ');
  const servMatch = fullText.match(/(?:yield[s]?|serves?|servings?)[:\s]+(\d+)/i);
  if (servMatch) servings = parseInt(servMatch[1], 10);
  const prepMatch = fullText.match(/prep\s*time[:\s]+(\d+)/i);
  if (prepMatch) prepTime = parseInt(prepMatch[1], 10);
  const cookMatch = fullText.match(/cook\s*time[:\s]+(\d+)/i);
  if (cookMatch) cookTime = parseInt(cookMatch[1], 10);

  function cleanMarkdown(s: string): string {
    return s
      .replace(/\[([^\]]+)\]\([^)]+\)/g, (_, text) => text)
      .replace(/[*_~`]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function stripListPrefix(l: string): string {
    return l.replace(/^([*\-\s▢☐☑✓]|\[\s*[xX]?\s*\])+/, '').trim();
  }

  function looksLikeIngredient(l: string): boolean {
    const clean = cleanMarkdown(stripListPrefix(l));
    return /^\d|^[¼½¾⅓⅔]|^\d+\s*\/\s*\d+|^(?:a |an |some |pinch|dash|handful|splash|few|sprinkle|extra)/i.test(clean);
  }

  // Find dedicated Ingredients and Instructions section anchors in the recipe card
  let ingSectionIdx = lines.findIndex(l => /^#+\s*ingredients/i.test(l));
  let instSectionIdx = lines.findIndex(l => /^#+\s*(?:instructions|directions|method|preparation)/i.test(l));

  // If no explicit "### Ingredients" header, look for "### Description" or first ingredient-like header
  let recipeCardStart = ingSectionIdx !== -1 ? ingSectionIdx + 1 : 0;
  if (ingSectionIdx === -1) {
    const dIdx = lines.findIndex(l => /^#+\s*description/i.test(l));
    if (dIdx !== -1) {
      recipeCardStart = dIdx;
    } else {
      for (let i = 0; i < lines.length; i++) {
        if (/^#{2,4}\s/.test(lines[i])) {
          for (let j = i + 1; j < Math.min(i + 6, lines.length); j++) {
            if (looksLikeIngredient(lines[j])) {
              recipeCardStart = i;
              break;
            }
          }
          if (recipeCardStart > 0) break;
        }
      }
    }
  }

  const ingSearchEnd = instSectionIdx !== -1 ? instSectionIdx : lines.length;

  // Pass 1: Parse ingredient sections between recipeCardStart and Instructions
  const ingredientSections: IngredientSection[] = [];
  let currentSectionTitle = 'Ingredients';
  let currentItems: IngredientItem[] = [];

  for (let i = recipeCardStart; i < ingSearchEnd; i++) {
    const l = lines[i];

    if (l === '* * *' || l === '---' || /cook\s*mode/i.test(l)) {
      if (currentItems.length > 0) {
        ingredientSections.push({
          id: `sec-${Math.random().toString(36).substr(2, 6)}`,
          title: currentSectionTitle,
          items: currentItems
        });
        currentItems = [];
      }
      continue;
    }

    // Section headings like #### Dough, #### Toppings
    const headingMatch = l.match(/^#{3,5}\s+(.+)/);
    if (headingMatch) {
      const h = headingMatch[1].replace(/:$/, '').trim();
      if (!h.match(/description|note|tip|instruction|keyword|author|rating|print/i) && h.length < 80) {
        if (currentItems.length > 0) {
          ingredientSections.push({
            id: `sec-${Math.random().toString(36).substr(2, 6)}`,
            title: currentSectionTitle,
            items: currentItems
          });
          currentItems = [];
        }
        currentSectionTitle = h;
      }
      continue;
    }

    if (looksLikeIngredient(l)) {
      const raw = cleanMarkdown(stripListPrefix(l));
      if (raw.length > 2) {
        currentItems.push(parseIngredientLine(convertFahrenheitToCelsiusInText(raw)));
      }
    }
  }

  if (currentItems.length > 0) {
    ingredientSections.push({
      id: `sec-${Math.random().toString(36).substr(2, 6)}`,
      title: currentSectionTitle,
      items: currentItems
    });
  }

  // Pass 2: Parse numbered instruction steps strictly within the Instructions section
  const instructionSteps: string[] = [];
  const instStartIdx = instSectionIdx !== -1 ? instSectionIdx + 1 : 0;
  const instEndIdx = lines.findIndex((l, idx) => idx > instStartIdx && /^#+\s*(?:notes|nutrition|faq|comments)/i.test(l));
  const finalInstEnd = instEndIdx !== -1 ? instEndIdx : lines.length;

  for (let i = instStartIdx; i < finalInstEnd; i++) {
    const l = lines[i];
    const stepMatch = l.match(/^(\d+)\.\s{1,8}(.+)/);
    if (stepMatch) {
      const text = cleanMarkdown(stepMatch[2]);
      if (text.length > 10) {
        instructionSteps.push(text);
      }
    }
  }

  // Some sites list steps as plain bullets instead of a numbered list
  if (instructionSteps.length === 0 && instSectionIdx !== -1) {
    for (let i = instStartIdx; i < finalInstEnd; i++) {
      const bullet = lines[i].match(/^[*-]\s+(.+)/);
      const text = bullet ? cleanMarkdown(bullet[1]) : '';
      if (text.length > 10) instructionSteps.push(text);
    }
  }

  if (ingredientSections.length === 0 && instructionSteps.length === 0) return null;

  const instructions: InstructionStep[] = instructionSteps.map((text, idx) => {
    let timerMinutes: number | undefined;
    const timerMatch = text.match(/(?:bake|cook|boil|simmer|roast|rest|chill|rise|heat|knead)\s+(?:for\s+)?(\d+)[\s-]*(?:to[\s-]*(\d+)\s*)?(?:min|mins|minutes|hour|hours)/i);
    if (timerMatch) {
      const val = parseInt(timerMatch[2] || timerMatch[1], 10);
      timerMinutes = text.toLowerCase().includes('hour') ? val * 60 : val;
    }
    return { id: `st-parsed-${idx + 1}`, stepNumber: idx + 1, text: convertFahrenheitToCelsiusInText(text), timerMinutes };
  });

  return {
    title,
    description,
    servings,
    prepTime,
    cookTime,
    image,
    sourceUrl,
    ingredientSections: ingredientSections.length > 0 ? ingredientSections : [{ id: 'sec-1', title: 'Ingredients', items: [{ id: 'ing-1', amount: 1, unit: '', name: 'See source recipe' }] }],
    instructions: instructions.length > 0 ? instructions : [{ id: 'st-1', stepNumber: 1, text: 'Follow instructions as per recipe source.' }],
    category: 'Main',
    tags: ['Web Import'],
  };
}

// ---------------------------------------------------------------------------
// Web URL fetching. Primary: Jina AI reader (gets past some bot protection, free, no key).
// Fallback: public HTML proxies. Both return the page; what we do with it differs:
// parseUrlToRecipe reads the recipe out of it, fetchPageText returns its text (for the AI re-parse).
// ---------------------------------------------------------------------------

export const BLOCKED_SITE_MESSAGE =
  'This site blocks automated access (bot protection). Open the page in your browser, select all and copy it, then use the "Paste HTML / Text" tab.';

const HTML_PROXIES: Array<{ name: string; fetch: (u: string) => Promise<string> }> = [
  {
    name: 'allorigins',
    fetch: async (u) => {
      const res = await fetch(`https://api.allorigins.win/get?url=${encodeURIComponent(u)}`);
      if (!res.ok) return '';
      const data = await res.json();
      return data.contents || '';
    },
  },
  {
    name: 'codetabs',
    fetch: async (u) => {
      const res = await fetch(`https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(u)}`);
      return res.ok ? await res.text() : '';
    },
  },
  {
    name: 'cors-get-proxy',
    fetch: async (u) => {
      const res = await fetch(`https://cors-get-proxy.sirnev.workers.dev/?url=${encodeURIComponent(u)}`);
      return res.ok ? await res.text() : '';
    },
  },
  {
    name: 'htmlproxy',
    fetch: async (u) => {
      const res = await fetch(`https://htmlproxy.site/?url=${encodeURIComponent(u)}`);
      return res.ok ? await res.text() : '';
    },
  },
];

export interface UrlParseResult {
  recipe: Partial<Recipe>;
  method: string; // which strategy found the recipe, for the activity log
}

export async function parseUrlToRecipe(
  url: string,
  onStep?: (step: string) => void
): Promise<UrlParseResult> {
  if (isPicnicShareLink(url)) return parsePicnicLink(url, onStep);

  let blocked = false; // a bot-protection page came back instead of the recipe

  // 1) Jina, raw HTML: use the site's structured recipe data (JSON-LD).
  onStep?.('Jina reader (recipe data)');
  try {
    const htmlRes = await fetch(`https://r.jina.ai/${url}`, { headers: { 'X-Return-Format': 'html' } });
    if (htmlRes.ok) {
      const html = await htmlRes.text();
      if (looksLikeBlockedPage(html)) blocked = true;
      else if (html.includes('ld+json')) {
        const parsed = parseHtmlContentToRecipe(html, url);
        if (isUsableRecipe(parsed) && parsed.title !== 'Imported Recipe') return { recipe: parsed, method: 'Jina reader (recipe data)' };
      }
    }
  } catch (_) { /* fall through to markdown */ }

  // 2) Jina, markdown: pick the recipe card out of the page text.
  onStep?.('Jina reader (page text)');
  try {
    const jinaRes = await fetch(`https://r.jina.ai/${url}`, {
      headers: { 'Accept': 'text/plain', 'X-Return-Format': 'markdown' },
    });
    if (jinaRes.ok) {
      const markdown = await jinaRes.text();
      if (looksLikeBlockedPage(markdown)) blocked = true;
      else if (markdown && markdown.length > 300) {
        const parsed = parseJinaMarkdownToRecipe(markdown, url);
        if (isUsableRecipe(parsed)) return { recipe: parsed, method: 'Jina reader (page text)' };
      }
    }
  } catch (_) { /* fall through to HTML proxies */ }

  // 3) Public HTML proxies.
  for (const proxy of HTML_PROXIES) {
    onStep?.(`Proxy: ${proxy.name}`);
    try {
      const text = await proxy.fetch(url);
      if (text && text.length > 200) {
        if (looksLikeBlockedPage(text)) {
          blocked = true;
          continue;
        }
        const parsed = parseHtmlContentToRecipe(text, url);
        if (isUsableRecipe(parsed)) return { recipe: parsed, method: `Proxy: ${proxy.name}` };
      }
    } catch (_) { /* try next */ }
  }

  if (blocked) throw new Error(BLOCKED_SITE_MESSAGE);
  throw new Error('Could not find a recipe on this page. Open it in a new tab, copy the page content, and use the "Paste HTML / Text" tab to import it.');
}

/** The readable text of a page (no recipe parsing), for handing to an AI. */
export async function fetchPageText(url: string): Promise<{ text: string; method: string }> {
  let blocked = false;

  try {
    const res = await fetch(`https://r.jina.ai/${url}`, { headers: { 'Accept': 'text/plain', 'X-Return-Format': 'markdown' } });
    if (res.ok) {
      const markdown = await res.text();
      if (looksLikeBlockedPage(markdown)) blocked = true;
      else if (markdown.length > 300) return { text: markdown, method: 'Jina reader (page text)' };
    }
  } catch (_) { /* fall through */ }

  for (const proxy of HTML_PROXIES) {
    try {
      const html = await proxy.fetch(url);
      if (html && html.length > 200) {
        if (looksLikeBlockedPage(html)) {
          blocked = true;
          continue;
        }
        const text = htmlToText(html);
        if (text.length > 300) return { text, method: `Proxy: ${proxy.name}` };
      }
    } catch (_) { /* try next */ }
  }

  if (blocked) throw new Error(BLOCKED_SITE_MESSAGE);
  throw new Error('Could not fetch the page. Paste its text instead.');
}

// Picnic share links redirect (within Picnic's own hosts) to a public recipe page that carries schema.org
// data. Only what the link returns openly is used: no login, no private app API. If the page is only the
// "open this in the app" page, or has just Open Graph tags, nothing is saved and the user is told to paste the text.
async function parsePicnicLink(url: string, onStep?: (step: string) => void): Promise<UrlParseResult> {
  let og: { title: string; image?: string } | null = null;
  const attempts: Array<{ name: string; get: () => Promise<string> }> = [
    {
      name: 'Jina reader (Picnic recipe data)',
      get: async () => {
        const res = await fetch(`https://r.jina.ai/${url}`, { headers: { 'X-Return-Format': 'html' } });
        return res.ok ? await res.text() : '';
      },
    },
    ...HTML_PROXIES.map((p) => ({ name: `Proxy: ${p.name}`, get: () => p.fetch(url) })),
  ];
  for (const attempt of attempts) {
    onStep?.(attempt.name);
    try {
      const html = await attempt.get();
      if (!html) continue;
      const parsed = parseHtmlContentToRecipe(html, url);
      if (isUsableRecipe(parsed) && parsed.title !== 'Imported Recipe') return { recipe: parsed, method: attempt.name };
      og = og || parseOpenGraph(html);
    } catch (_) { /* try next */ }
  }
  throw new Error(og ? picnicOpenGraphOnlyMessage(og.title) : PICNIC_APP_ONLY_MESSAGE);
}
