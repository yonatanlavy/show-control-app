import { sampleShow, type AudioCue } from '../../src/domain';
import { newShow } from '../../src/library/operations';
import { copySongToSection, librarySongs } from '../../src/music/library';
import { validateMusicRecommendations } from '../../src/ai/music-recommendations';

let next = 0; const id = () => 'lane3-copy-' + ++next;
const audio = sampleShow.cues.bed as AudioCue;

describe('lane 3: copying a library song', () => {
  it('reuses destination media whose checksum differs only in hex case', () => {
    const asset = { ...sampleShow.media[audio.mediaAssetId]!, checksumSha256: 'ab'.repeat(32) };
    const source = { ...sampleShow, media: { ...sampleShow.media, [audio.mediaAssetId]: asset } };
    const target = { ...newShow('Target', id, () => '2026-10-14T00:00:00Z'), media: { shared: { ...asset, id: 'shared', checksumSha256: 'AB'.repeat(32) } } };
    const result = copySongToSection(target, source, audio.id, target.sets[0]!.id, id);
    expect(Object.keys(result.media)).toEqual(['shared']);
    expect((result.cues[result.sets[0]!.cueOrder[0]!] as AudioCue).mediaAssetId).toBe('shared');
  });
});

describe('lane 3: clarification choices', () => {
  const songs = librarySongs([sampleShow]);
  it('offers each distinct non-blank choice once', () => {
    const plan = validateMusicRecommendations({ summary: 'Choose.', clarification: 'Warm or tense?', choices: ['Warm', ' Warm ', '   ', 'Tense'], suggestions: [] }, songs);
    expect(plan.choices).toEqual(['Warm', 'Tense']);
  });
  it('rejects a clarification whose only choices are blank', () => {
    expect(() => validateMusicRecommendations({ summary: 'Choose.', clarification: 'Warm or tense?', choices: ['  '], suggestions: [] }, songs)).toThrow('MUSIC_AI_INVALID');
  });
});

describe('lane 3: outside source suggestions', () => {
  const songs = librarySongs([sampleShow]);
  const outside = { source: 'search', libraryId: null, title: 'New title', artist: '', searchQuery: 'New title artist', category: 'ambient', reason: 'Fits.', start: 'Start.', stop: 'Stop.' };
  const plan = (searchQuery: string) => ({ summary: 'Try this.', clarification: null, choices: [], suggestions: [{ ...outside, searchQuery }] });
  it.each([' a', '-v song', 'javascript:alert(1)', 'data:audio/mp3;base64,AAA'])('rejects a query that Find source would refuse: %p', (query) => {
    expect(() => validateMusicRecommendations(plan(query), songs)).toThrow('MUSIC_AI_INVALID');
  });
  it('trims the query it will search for', () => {
    expect(validateMusicRecommendations(plan('  Gymnopédie Satie  '), songs).suggestions[0]!.searchQuery).toBe('Gymnopédie Satie');
  });
});
