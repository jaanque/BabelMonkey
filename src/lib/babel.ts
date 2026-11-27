// BabelMonkey — Motor matemático reversible por páginas (40 líneas × 80 caracteres = 3.200 chars, B = 32 = 2^5)

export const ALPHABET = 'abcdefghijklmnopqrstuvwxyz .,?!-'; // 32 = 2^5 caracteres

if (ALPHABET.length !== 32) {
  throw new Error(`ALPHABET debe tener exactamente 32 caracteres, tiene ${ALPHABET.length}`);
}

const CHAR_TO_IDX = new Map<string, number>();
for (let i = 0; i < ALPHABET.length; i++) {
  CHAR_TO_IDX.set(ALPHABET[i]!, i);
}

export const LINE_LEN = 80;
export const LINES_PER_PAGE = 40;
export const PAGE_LEN = LINE_LEN * LINES_PER_PAGE; // 3.200 caracteres

export const TOTAL_BITS = 16000n; // 3200 * 5
export const HALF_BITS = 8000n;
export const HALF_MASK = (1n << 8000n) - 1n;
const FULL_MASK = (1n << 16000n) - 1n;

const C1 = 0x9e3779b97f4a7c15f39cc0605cedc8341082276bf3a27251f86c6a11d0c18e95n;
// Constante de 8000 bits derivada de C1 para difundir entropía en toda la mitad
const C_FULL = (() => {
  let acc = 0n;
  for (let i = 0; i < 32; i++) {
    acc = (acc << 256n) | (C1 ^ BigInt(i * 0x9e3779b9 + 1));
  }
  return acc & HALF_MASK;
})();

function roundFn(r: bigint, round: number): bigint {
  const k = (C_FULL + C1 * BigInt(round + 1)) & HALF_MASK;
  let h = ((r ^ k) * 0x100000001b3n) & HALF_MASK;
  h = ((h ^ (h >> 513n) ^ (h << 1021n)) * 0xbf58476d1ce4e5b9n) & HALF_MASK;
  h = h ^ (h >> 1021n) ^ (h << 2053n) ^ (h << 4099n) ^ (h >> 3001n);
  return h & HALF_MASK;
}

/** Normaliza al alfabeto de 32 caracteres (minúsculas, sin tildes, signos básicos). */
export function normalize(text: string): string {
  const folded = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  let out = '';
  for (let i = 0; i < folded.length; i++) {
    const ch = folded[i]!;
    out += CHAR_TO_IDX.has(ch) ? ch : ' ';
  }
  return out;
}

function intToText(v: bigint): string {
  const chars = new Array<string>(PAGE_LEN);
  let cur = v & FULL_MASK;
  for (let i = PAGE_LEN - 1; i >= 0; i--) {
    chars[i] = ALPHABET[Number(cur & 31n)]!;
    cur >>= 5n;
  }
  return chars.join('');
}

function textToInt(text: string): bigint {
  let v = 0n;
  for (let i = 0; i < PAGE_LEN; i++) {
    const idx = CHAR_TO_IDX.get(text[i] ?? ' ') ?? 26;
    v = (v << 5n) | BigInt(idx);
  }
  return v;
}

/** Convierte un número de página (bigint >= 0n) en 3.200 caracteres deterministas. */
export function pageToText(page: bigint): string {
  const v = (page < 0n ? 0n : page) & FULL_MASK;
  let l = (v >> HALF_BITS) & HALF_MASK;
  let r = v & HALF_MASK;
  for (let i = 0; i < 4; i++) {
    const nextR = (l ^ roundFn(r, i)) & HALF_MASK;
    l = r;
    r = nextR;
  }
  return intToText((l << HALF_BITS) | r);
}

/** Inversa exacta de pageToText: recupera el número de página desde 3.200 caracteres. */
export function textToPage(text: string): bigint {
  const normalized = normalize(text).padEnd(PAGE_LEN, ' ').slice(0, PAGE_LEN);
  const v = textToInt(normalized);
  let l = (v >> HALF_BITS) & HALF_MASK;
  let r = v & HALF_MASK;
  for (let i = 3; i >= 0; i--) {
    const prevR = l;
    const prevL = (r ^ roundFn(l, i)) & HALF_MASK;
    l = prevL;
    r = prevR;
  }
  return ((l << HALF_BITS) | r) & FULL_MASK;
}

function hash64(str: string): bigint {
  let h = 0xcbf29ce484222325n;
  for (let i = 0; i < str.length; i++) {
    h ^= BigInt(str.charCodeAt(i));
    h = (h * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return h;
}

export interface SearchResult {
  page: bigint;
  offset: number;
  length: number;
}

/** Busca cualquier frase (máx. 3.200 caracteres) y devuelve el número de página exacto. */
export function searchPhrase(query: string): SearchResult {
  const clean = normalize(query).slice(0, PAGE_LEN);
  const len = clean.length;
  if (len === 0) {
    return { page: 0n, offset: 0, length: 0 };
  }

  let seed = hash64(clean);
  const nextRand = (): number => {
    seed = (seed * 6364136223846793005n + 1442695040888963407n) & 0xffffffffffffffffn;
    return Number((seed >> 32n) & 31n);
  };

  const slack = PAGE_LEN - len;
  const offset = slack > 0 ? Number((seed >> 16n) % BigInt(slack + 1)) : 0;

  const chars = new Array<string>(PAGE_LEN);
  for (let i = 0; i < PAGE_LEN; i++) {
    if (i >= offset && i < offset + len) {
      chars[i] = clean[i - offset]!;
    } else {
      chars[i] = ALPHABET[nextRand()]!;
    }
  }

  const page = textToPage(chars.join(''));
  return { page, offset, length: len };
}
