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

/**
 * A new song's name from its file name. Surrounding spaces are not a name, so a
 * file called "   .mp3" is named Audio instead of failing after its media was copied.
 * The bound never splits a character in two.
 */
export function importedSongName(displayName: string, fallback = 'Audio'): string {
  // Only a real extension goes: "Mr. Blue Sky" or "Version 2.0" from a provider without one keeps its name.
  const base = displayName.replace(/\.(?=[a-z0-9]*[a-z])[a-z0-9]{1,8}$/i, '').trim().normalize('NFC');
  let name = '';
  for (const character of base) {
    if (name.length + character.length > LIBRARY_NAME_MAX_LENGTH) break;
    name += character;
  }
  return name.trim() || fallback;
}

/**
 * A song's name for a place that already shows its number: "01 Walk-in" at place 1 reads "Walk-in".
 * Display only, the saved name never changes. A number that disagrees with the place stays, because that
 * difference matters, and so does every number that may belong to the title: "7 Rings", "3-Way Split", "1.5 Miles".
 * `padded` says that this playlist numbers its files 01, 02, … (`numbersFiles`): only then is the "10" of
 * "10 Bows" at place 10 a file number too, since there is no zero left to show it.
 */
export function songTitle(name: string, position: number, padded = false): string {
  const match = /^\s*(\d+)(\s*[.\-_–—)]\s*|\s+)(?=(.*))/su.exec(name);
  if (!match) return name;
  const [taken, digits, separator, rest] = match as unknown as [string, string, string, string];
  if (Number(digits) !== position || !/[^\d\s.\-_–—)]/u.test(rest)) return name;
  const zero = digits.startsWith('0');
  const spaced = /\s/.test(separator); const mark = separator.trim();
  if (!mark && !zero && !(padded && position >= 10)) return name;
  if (/^[\-–—]$/.test(mark) && !zero && !spaced) return name;
  if (mark && !spaced && /^\d/.test(rest)) return name;
  return name.slice(taken.length).trim();
}

/** Whether a playlist's files carry their own places with a zero in front, for `songTitle`. */
export function numbersFiles(names: readonly (string | undefined)[]): boolean {
  return names.some((name, index) => name !== undefined && /^\s*0/.test(name) && songTitle(name, index + 1) !== name);
}

/** Performers number their files "1", "2" … "10". Number runs compare by value, everything else as text. */
export function compareFileNames(a: string, b: string): number {
  const parts = (name: string) => name.normalize('NFKC').toLowerCase().match(/\d+|\D+/g) ?? [];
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
