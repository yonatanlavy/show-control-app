import { numbersFiles, songTitle } from '../../src/library/names';

describe('a song name beside its own number', () => {
  it.each([
    ['01 Walk-in', 1, 'Walk-in'], ['1. Walk-in', 1, 'Walk-in'], ['1 - Walk-in', 1, 'Walk-in'], ['01_Walk-in', 1, 'Walk-in'],
    ['01-Walk-in', 1, 'Walk-in'], ['01 – Walk-in', 1, 'Walk-in'], ['1) Walk-in', 1, 'Walk-in'], ['001 Walk-in', 1, 'Walk-in'], ['12. Bows', 12, 'Bows'],
    ['02 פתיחה - הניבוי', 2, 'פתיחה - הניבוי'], ['03 זמן 24 שעות', 3, 'זמן 24 שעות'], ['01 7 Rings', 1, '7 Rings'], ['07. 7 Rings', 7, '7 Rings'], ['04 #1 Crush', 4, '#1 Crush'],
  ])('shows %j at place %i as %j', (name, place, shown) => { expect(songTitle(name, place)).toBe(shown) });

  it.each([
    // The number says another place: the performer has to see that.
    ['01 Walk-in', 2], ['10. Bows', 1],
    // The number is part of the title.
    ['7 Rings', 7], ['24K Magic', 24], ['99 Luftballons', 99], ['3-Way Split', 3], ['1.5 Miles', 1], ['1-2-3 Go', 1], ['1st Dance', 1], ['10 Bows', 10],
    // Nothing would be left to read.
    ['01', 1], ['7', 7], ['01 ', 1], ['01 02', 1], ['1. ', 1], ['01 - 02', 1], ['', 1], ['Walk-in 01', 1],
  ])('leaves %j at place %i alone', (name, place) => { expect(songTitle(name, place)).toBe(name) });

  it('reads the tenth file like the first nine, but only in a playlist that numbers its files', () => {
    const files = [...Array.from({ length: 9 }, (_, index) => `0${index + 1} Song`), '10 Bows'];
    expect(numbersFiles(files)).toBe(true); expect(numbersFiles(['Opener', '7 Rings', undefined])).toBe(false); expect(numbersFiles(['03 Moved', '01 Moved'])).toBe(false);
    expect(songTitle('10 Bows', 10, true)).toBe('Bows'); expect(songTitle('10 Bows', 9, true)).toBe('10 Bows');
    // Someone who pads writes "07 7 Rings", so a bare 7 is still the title.
    expect(songTitle('7 Rings', 7, true)).toBe('7 Rings');
  });
});
