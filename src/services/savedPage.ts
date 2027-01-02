import { decodeHtmlEntities, htmlToText } from './recipeParserService';

// Reading a web page the user saved in the browser (.html, .htm, .mhtml, .mht).
// Nothing in the file is run or shown: it is only text that is searched. Scripts (except JSON-LD), styles,
// SVG, pictures and data: addresses are dropped first, so a 5 MB page with pictures stays small enough
// for localStorage (about 5 MB for the whole app).

export type SavedPageKind = 'html' | 'mhtml';

export interface SavedPage {
  kind: SavedPageKind;
  /** HTML: the cleaned page (JSON-LD kept). MHTML: the visible text of the page. */
  text: string;
  sourceUrl?: string;
}

export const MAX_FILE_BYTES = 30 * 1024 * 1024;
const MAX_STORED_CHARS = 1_000_000;
const MAX_TEXT_CHARS = 200_000;

export const savedPageKindFromName = (name: string): SavedPageKind | null => {
  const n = name.toLowerCase();
  if (/\.(mhtml|mht)$/.test(n)) return 'mhtml';
  if (/\.(html|htm)$/.test(n)) return 'html';
  return null;
};

const cleanUrl = (u: string | undefined | null): string | undefined => {
  const url = (u || '').trim();
  return /^https?:\/\/[^\s"'<>]+$/i.test(url) ? url : undefined;
};

/** The web address of the original page, from a saved HTML file. */
export function findSourceUrlInHtml(html: string): string | undefined {
  const head = html.slice(0, 400_000);
  const saved = head.match(/<!--\s*saved from url=\(\d+\)(\S+?)\s*-->/i); // Chrome, Edge, Brave
  const canonical = head.match(/<link\b[^>]*\brel=["']?canonical["']?[^>]*>/i)?.[0];
  const og = head.match(/<meta\b[^>]*\bproperty=["']og:url["'][^>]*>/i)?.[0];
  const attr = (tag: string | undefined, name: string) =>
    tag && decodeHtmlEntities(tag.match(new RegExp(`\\b${name}=["']([^"']*)["']`, 'i'))?.[1] || '');
  return cleanUrl(saved?.[1]) || cleanUrl(attr(canonical, 'href') || undefined) || cleanUrl(attr(og, 'content') || undefined);
}

/** Drop what is never a recipe and is big: scripts (JSON-LD stays), styles, SVG, comments, pictures, data: addresses. */
export function cleanSavedHtml(html: string): string {
  const cleaned = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b([^>]*)>[\s\S]*?<\/script\s*>/gi, (m, attrs: string) => (/ld\+json/i.test(attrs) ? m : ''))
    .replace(/<(style|svg|noscript|iframe|canvas|template)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<(img|source|link|meta|video|audio|picture)\b[^>]*>/gi, (m) => (/^<meta\b/i.test(m) && !/data:/i.test(m) ? m : ''))
    .replace(/data:[a-z0-9.+-]+\/[a-z0-9.+-]+(;[a-z0-9=._-]+)*,[^"')\s>]*/gi, '');
  if (cleaned.length <= MAX_STORED_CHARS) return cleaned;
  // Still big: keep the JSON-LD blocks and the visible text only
  const blocks = cleaned.match(/<script\b[^>]*ld\+json[^>]*>[\s\S]*?<\/script\s*>/gi) || [];
  return `${blocks.join('\n')}\n<body>${htmlToText(cleaned).slice(0, MAX_TEXT_CHARS).split('\n').map((l) => `<p>${l.replace(/</g, '&lt;')}</p>`).join('')}</body>`;
}

const decodeBytes = (bytes: number[], charset: string): string => {
  try {
    return new TextDecoder(charset || 'utf-8').decode(new Uint8Array(bytes));
  } catch {
    return new TextDecoder('utf-8').decode(new Uint8Array(bytes));
  }
};

const decodeBody = (body: string, encoding: string, charset: string): string => {
  const enc = encoding.toLowerCase();
  if (enc === 'base64') {
    try {
      const bin = atob(body.replace(/[^A-Za-z0-9+/=]/g, ''));
      return decodeBytes(Array.from(bin, (c) => c.charCodeAt(0)), charset);
    } catch {
      return '';
    }
  }
  if (enc === 'quoted-printable') {
    const joined = body.replace(/=\r?\n/g, '');
    const bytes: number[] = [];
    for (let i = 0; i < joined.length; i++) {
      const c = joined[i];
      if (c === '=' && /^[0-9A-Fa-f]{2}$/.test(joined.slice(i + 1, i + 3))) {
        bytes.push(parseInt(joined.slice(i + 1, i + 3), 16));
        i += 2;
      } else {
        // a character outside ASCII in an already decoded string: keep its UTF-8 bytes
        bytes.push(...new TextEncoder().encode(c));
      }
    }
    return decodeBytes(bytes, charset);
  }
  return body;
};

const headerValue = (headers: string, name: string): string => {
  const unfolded = headers.replace(/\r?\n[ \t]+/g, ' ');
  return unfolded.match(new RegExp(`^${name}:[ \\t]*(.*)$`, 'im'))?.[1]?.trim() || '';
};

/** The first text/html part of an MHTML file, decoded, and the address the page came from. */
export function readMhtml(raw: string): { html: string; sourceUrl?: string } | null {
  const split = (s: string): [string, string] => {
    const m = s.match(/\r?\n\r?\n/);
    return m && m.index !== undefined ? [s.slice(0, m.index), s.slice(m.index + m[0].length)] : [s, ''];
  };
  const [topHeaders, topBody] = split(raw);
  const topType = headerValue(topHeaders, 'Content-Type');
  const sourceUrl = cleanUrl(headerValue(topHeaders, 'Snapshot-Content-Location'));
  const boundary = topType.match(/boundary="?([^";\s]+)"?/i)?.[1];
  const parts = boundary ? topBody.split(`--${boundary}`).slice(1) : [raw];
  for (const part of parts) {
    const [headers, body] = split(part.replace(/^\r?\n/, ''));
    const type = headerValue(headers, 'Content-Type');
    if (!/^text\/html/i.test(type)) continue;
    const html = decodeBody(body, headerValue(headers, 'Content-Transfer-Encoding'), type.match(/charset="?([\w-]+)"?/i)?.[1] || 'utf-8');
    const location = cleanUrl(headerValue(headers, 'Content-Location'));
    return { html, sourceUrl: sourceUrl || location };
  }
  return null;
}

export class SavedPageError extends Error {}

/** Turn the text of a saved page file into what the import works on. Throws a SavedPageError with a clear message. */
export function readSavedPage(raw: string, fileName: string): SavedPage {
  const kind = savedPageKindFromName(fileName);
  if (!kind) throw new SavedPageError('That file is not a saved web page. Choose a .html, .htm, .mhtml or .mht file.');
  if (!raw.trim()) throw new SavedPageError('That file is empty.');
  if (kind === 'mhtml') {
    const part = readMhtml(raw);
    if (!part || !part.html.trim()) throw new SavedPageError('Could not read that web page file. Save the page as HTML, or copy the recipe text.');
    const text = htmlToText(cleanSavedHtml(part.html)).slice(0, MAX_TEXT_CHARS);
    if (text.trim().length < 50) throw new SavedPageError('There is no text in that web page file. Save the page as HTML, or copy the recipe text.');
    return { kind, text, sourceUrl: part.sourceUrl || findSourceUrlInHtml(part.html) };
  }
  if (!/<(html|body|head|div|p|script)\b/i.test(raw) || raw.slice(0, 2000).includes('\u0000')) {
    throw new SavedPageError('That file does not look like a web page. Choose a saved .html page.');
  }
  return { kind, text: cleanSavedHtml(raw), sourceUrl: findSourceUrlInHtml(raw) };
}
