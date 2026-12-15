import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const repo = path.resolve(__dirname, '..', '..');
const locales = ['he', 'en', 'es', 'fr', 'de', 'it', 'pt', 'ru', 'ja', 'ar'];
let fixture: string;

function runAgainst(messages: Record<string, Record<string, string>>) {
  writeFileSync(path.join(fixture, 'src', 'i18n', 'messages.ts'), `export const messages = ${JSON.stringify(messages)};\n`);
  const result = spawnSync(process.execPath, [path.join(fixture, 'scripts', 'check-translations.mjs')], { encoding: 'utf8' });
  // Node also echoes the throwing source line; read only the reported error.
  return { status: result.status, error: /^Error: (.*)$/m.exec(result.stderr)?.[1] ?? result.stderr };
}

beforeAll(() => {
  fixture = mkdtempSync(path.join(tmpdir(), 'translation-parity-'));
  mkdirSync(path.join(fixture, 'scripts'));
  mkdirSync(path.join(fixture, 'src', 'i18n'), { recursive: true });
  copyFileSync(path.join(repo, 'scripts', 'check-translations.mjs'), path.join(fixture, 'scripts', 'check-translations.mjs'));
  writeFileSync(path.join(fixture, 'package.json'), '{"private":true}\n');
  symlinkSync(path.join(repo, 'node_modules'), path.join(fixture, 'node_modules'), 'dir');
});
afterAll(() => rmSync(fixture, { recursive: true, force: true }));

it('names the missing and unexpected keys when key parity fails, with a capped list', () => {
  const english = Object.fromEntries(Array.from({ length: 25 }, (_, index) => [`key.${String(index).padStart(2, '0')}`, 'Text']));
  const hebrew = { 'key.00': 'טקסט', 'key.01': 'טקסט', 'key.02': 'טקסט', 'key.stale': 'טקסט' };
  const result = runAgainst(Object.fromEntries(locales.map((locale) => [locale, locale === 'he' ? hebrew : english])));
  expect(result.status).not.toBe(0);
  expect(result.error).toContain('Key parity failed: he; missing 22: key.03, key.04,');
  expect(result.error).toContain('key.22 (+2 more); not in English 1: key.stale');
  expect(result.error).not.toContain('key.23');
});

it('lists a short set of missing keys in full', () => {
  const english = { 'run.go': 'GO', 'run.panic': 'Panic' };
  const result = runAgainst(Object.fromEntries(locales.map((locale) => [locale, locale === 'he' ? { 'run.go': 'קדימה' } : english])));
  expect(result.status).not.toBe(0);
  expect(result.error).toContain('Key parity failed: he; missing 1: run.panic');
  expect(result.error).not.toContain('not in English');
});
