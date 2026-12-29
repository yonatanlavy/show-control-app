import type { AppLocale } from '../domain';

/** Authoring bound; existing imported documents retain their own schema bounds. */
export const LIBRARY_NAME_MAX_LENGTH = 200;

export function checkedName(name: string): string {
  const normalized = name.trim().normalize('NFC');
  if (!normalized || normalized.length > LIBRARY_NAME_MAX_LENGTH) throw new Error(`A name between 1 and ${LIBRARY_NAME_MAX_LENGTH} characters is required.`);
  return normalized;
}

export function validLibraryName(name: string): boolean {
  const normalized = name.trim().normalize('NFC');
  return normalized.length > 0 && normalized.length <= LIBRARY_NAME_MAX_LENGTH;
}

/** Only automatically generated copy names shorten a prefix to retain their suffix. */
export function copiedLibraryName(name: string, suffix = ' copy', maxLength = LIBRARY_NAME_MAX_LENGTH): string {
  const normalized = name.trim().normalize('NFC');
  const ending = suffix.normalize('NFC');
  const available = maxLength - ending.length;
  if (!normalized || !ending.trim() || !Number.isSafeInteger(maxLength) || maxLength > 256 || available < 1) throw new Error('Invalid copy name.');
  let prefix = '';
  for (const character of normalized) {
    if (prefix.length + character.length > available) break;
    prefix += character;
  }
  if (!prefix) throw new Error('Invalid copy name.');
  return (prefix.trimEnd() + ending).trim();
}

/** What a copied playlist or song is called, in the app's language: it is saved in the show and read out loud. */
const copyWord: Readonly<Record<AppLocale, string>> = { en: 'copy', he: 'עותק', es: 'copia', fr: 'copie', de: 'Kopie', it: 'copia', pt: 'cópia', ru: 'копия', ja: 'コピー', ar: 'نسخة' };
export const copySuffix = (locale: AppLocale): string => ` ${copyWord[locale]}`;

/** The name of a combined song whose songs do not all fit: it is saved in the show and read out loud, like a copy's. */
const andMore: Readonly<Record<AppLocale, (first: string, count: number) => string>> = {
  en: (first, count) => `${first} + ${count} more`, he: (first, count) => `${first} ועוד ${count}`, es: (first, count) => `${first} y ${count} más`, fr: (first, count) => `${first} et ${count} autres`,
  de: (first, count) => `${first} und ${count} weitere`, it: (first, count) => `${first} e altri ${count}`, pt: (first, count) => `${first} e mais ${count}`, ru: (first, count) => `${first} и ещё ${count}`,
  ja: (first, count) => `${first} ほか${count}曲`, ar: (first, count) => `${first} و${count} أخرى`,
};
export const moreSongs = (locale: AppLocale) => andMore[locale];

/** The same name, with a number behind it when another show, playlist or song already has it. */
export function freeName(name: string, taken: readonly string[], maxLength = LIBRARY_NAME_MAX_LENGTH): string {
  let free = name;
  for (let number = 2; taken.includes(free); number += 1) free = copiedLibraryName(name, ` ${number}`, maxLength);
  return free;
}

/** Direction marks, zero-width characters and line breaks: Hebrew and Arabic names bring them along from documents and messages. */
const unseen = '\\u200b\\u200e\\u200f\\u061c\\u202a-\\u202e\\u2060\\u2066-\\u2069\\ufeff';
const marks = new RegExp(`[${unseen}]`, 'g'); const edges = new RegExp(`^[\\s${unseen}]+|[\\s${unseen}]+$`, 'g');

/**
 * A new song's name from its file name. Surrounding spaces are not a name, so a
 * file called "   .mp3" is named Audio instead of failing after its media was copied.
 * The bound never splits a character in two.
 */
export function importedSongName(displayName: string, fallback = 'Audio'): string {
  // Only a real extension goes: "Mr. Blue Sky" or "Version 2.0" from a provider without one keeps its name.
  const base = displayName.replace(/\.(?=[a-z0-9]*[a-z])[a-z0-9]{1,8}$/i, '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(edges, '').normalize('NFC');
  let name = '';
  for (const character of base) {
    if (name.length + character.length > LIBRARY_NAME_MAX_LENGTH) break;
    name += character;
  }
  return name.trim() || fallback;
}

/** An Arabic keyboard types ٠١٢ or ۰۱۲. They number a file as much as 012 does, one character for one. */
const plainDigits = (text: string): string => text.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) & 15));

/** The number a file name starts with, when a title is left behind it: "01 Walk-in", "1. Walk-in", "10 Bows". */
function leadingNumber(name: string) {
  const bare = name.replace(edges, ''); const match = /^(\d+)(\s*[.\-_–—)]\s*|\s+)(?=(.*))/su.exec(plainDigits(bare));
  if (!match) return null;
  const [taken, digits, separator, rest] = match as unknown as [string, string, string, string];
  if (!/[^\d\s.\-_–—)]/u.test(rest)) return null;
  const zero = digits.startsWith('0'); const spaced = /\s/.test(separator); const mark = separator.trim();
  // "3-Way Split" and "1.5 Miles" are titles.
  const title = /^[\-–—]$/.test(mark) && !zero && !spaced || Boolean(mark) && !spaced && /^\d/.test(rest);
  return { value: Number(digits), width: digits.length, zero, title: bare.slice(taken.length).replace(edges, ''), sure: !title && (zero || Boolean(mark)), bare: !mark && !zero };
}

/**
 * The names in a playlist that carry a file number, when the playlist numbers its files 01, 02, …
 * They keep counting as numbers after a song is moved: beside the place 02, "04 Drawing" would read as two songs.
 */
export function numberedFiles(names: readonly (string | undefined)[]): ReadonlySet<string> {
  const found = names.flatMap((name) => { const lead = name === undefined ? null : leadingNumber(name); return lead ? [{ name: name!, ...lead }] : [] });
  const sure = found.filter((file) => file.sure);
  if (new Set(sure.map((file) => file.value)).size < 2 || sure.length * 2 < names.length) return new Set();
  // Someone who writes 01 … 09 writes a plain 10 next. "99 Luftballons" is not the tenth of ten, and "7 Rings" would be 07.
  const width = sure.find((file) => file.zero)?.width;
  const tens = found.filter((file) => file.bare && file.width === width && file.value <= names.length && found.filter((other) => other.value === file.value).length === 1);
  return new Set([...sure, ...tens].map((file) => file.name));
}

/**
 * A song's name for a place that already shows its number: "01 Walk-in" at place 1 reads "Walk-in".
 * Display only, the saved name never changes. Every number that may belong to the title stays: "7 Rings",
 * "3-Way Split", "1.5 Miles". `numbered` comes from `numberedFiles`; without it only a number that agrees with the place goes.
 */
export function songTitle(name: string, position: number, numbered?: ReadonlySet<string>): string {
  const lead = leadingNumber(name);
  return lead && (numbered?.has(name) || lead.sure && lead.value === position) ? lead.title : name;
}

/** Performers number their files "1", "2" … "10". Number runs compare by value, everything else as text. */
export function compareFileNames(a: string, b: string): number {
  const parts = (name: string) => plainDigits(name.normalize('NFKC')).replace(marks, '').toLowerCase().match(/\d+|\D+/g) ?? [];
  const left = parts(a); const right = parts(b);
  for (let index = 0; index < Math.min(left.length, right.length); index += 1) {
    const one = left[index]!; const two = right[index]!;
    if (/^\d/.test(one) && /^\d/.test(two)) {
      // Compare digits as text, so a very long number never loses precision.
      const first = one.replace(/^0+(?=\d)/, ''); const second = two.replace(/^0+(?=\d)/, '');
      const order = first.length - second.length || (first < second ? -1 : first > second ? 1 : 0);
      if (order) return order;
    } else {
      const order = one.localeCompare(two);
      if (order) return order;
    }
  }
  return left.length - right.length || a.localeCompare(b);
}

/**
 * A name, or what was typed to find it, as a search compares them. A phone's keyboard writes curly quotes where a
 * file has straight ones, and nobody types accents or vowel points to find a song. Japanese voicing marks stay: they are other sounds.
 */
export function searchText(value: string): string {
  return value.replace(/[\u2018\u2019\u201b\u02bc\u05f3\u00b4`]/g, "'").replace(/[\u201c\u201d\u201e\u05f4]/g, '"').replace(/\u05be/g, '-')
    .normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f\u0591-\u05c7\u064b-\u065f\u0670]/g, '').normalize('NFC');
}
