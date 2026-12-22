import { sampleShow, type AudioCue } from '../../src/domain';
import { newShow } from '../../src/library/operations';
import { copySongToSection } from '../../src/music/library';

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
