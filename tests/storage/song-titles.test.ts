import { numberedFiles, songTitle } from '../../src/library/names';

describe('a song name beside its own number', () => {
  it.each([
    ['01 Walk-in', 1, 'Walk-in'], ['1. Walk-in', 1, 'Walk-in'], ['1 - Walk-in', 1, 'Walk-in'], ['01_Walk-in', 1, 'Walk-in'],
    ['01-Walk-in', 1, 'Walk-in'], ['01 – Walk-in', 1, 'Walk-in'], ['1) Walk-in', 1, 'Walk-in'], ['001 Walk-in', 1, 'Walk-in'], ['12. Bows', 12, 'Bows'],
    ['02 פתיחה - הניבוי', 2, 'פתיחה - הניבוי'], ['03 זמן 24 שעות', 3, 'זמן 24 שעות'], ['01 7 Rings', 1, '7 Rings'], ['07. 7 Rings', 7, '7 Rings'], ['04 #1 Crush', 4, '#1 Crush'],
  ])('shows %j at place %i as %j', (name, place, shown) => { expect(songTitle(name, place)).toBe(shown) });

  it.each([
    // Alone, a number that says another place may be part of the name.
    ['01 Walk-in', 2], ['10. Bows', 1],
    // The number is part of the title.
    ['7 Rings', 7], ['24K Magic', 24], ['99 Luftballons', 99], ['3-Way Split', 3], ['1.5 Miles', 1], ['1-2-3 Go', 1], ['1st Dance', 1], ['10 Bows', 10],
    // Nothing would be left to read.
    ['01', 1], ['7', 7], ['01 ', 1], ['01 02', 1], ['1. ', 1], ['01 - 02', 1], ['', 1], ['Walk-in 01', 1],
  ])('leaves %j at place %i alone', (name, place) => { expect(songTitle(name, place)).toBe(name) });

  const files = [...Array.from({ length: 9 }, (_, index) => `0${index + 1} Song ${index + 1}`), '10 Bows'];
  it('reads the tenth file like the first nine, but only in a playlist that numbers its files', () => {
    const numbered = numberedFiles(files); expect(numbered.size).toBe(10);
    expect(songTitle('10 Bows', 10, numbered)).toBe('Bows'); expect(songTitle('10 Bows', 10)).toBe('10 Bows');
    expect(numberedFiles(['Opener', '7 Rings', undefined]).size).toBe(0); expect(numberedFiles(['01 Walk-in', 'Opener', 'Finale']).size).toBe(0);
  });
  it('never shows two numbers after a song was moved', () => {
    const moved = ['01 Walk-in', '04 Drawing', '02 Opener', '03 Volunteer', '10 Bows', '05 Book', '06 Bed', '07 Reveal', '08 Build', '09 Finale']; const numbered = numberedFiles(moved);
    expect(moved.map((name, index) => songTitle(name, index + 1, numbered))).toEqual(['Walk-in', 'Drawing', 'Opener', 'Volunteer', 'Bows', 'Book', 'Bed', 'Reveal', 'Build', 'Finale']);
    const dotted = numberedFiles(['2. Opener', '1. Walk-in', 'Encore']); expect(songTitle('2. Opener', 1, dotted)).toBe('Opener');
  });
  it('keeps the numbers that belong to a title, also between numbered files', () => {
    const numbered = numberedFiles(['7 Rings', '99 Luftballons', '3-Way Split', '1.5 Miles', ...files]);
    for (const name of ['7 Rings', '99 Luftballons', '3-Way Split', '1.5 Miles']) expect(songTitle(name, 7, numbered)).toBe(name);
    // Two songs with one number: only one can be the file's own, so neither is cut.
    const twice = numberedFiles([...files, '10 Minutes']); expect(songTitle('10 Minutes', 11, twice)).toBe('10 Minutes');
  });
});
