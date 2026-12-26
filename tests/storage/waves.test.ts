import * as fs from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fileSystem as mockPhoneFiles, phone, startPhone, stopPhone } from '../support/phone-storage'

jest.mock('expo-file-system', () => mockPhoneFiles())
type Waves = typeof import('../../src/storage/waves')
/** As after the app was opened again: nothing is known from before but what lies on the phone. */
const opened = (): Waves => { let waves!: Waves; jest.isolateModules(() => { waves = jest.requireActual<Waves>('../../src/storage/waves') }); return waves }
const song = (letter: string, ext = 'mp3') => `file:///app/show-control-library/media/${letter.repeat(64)}.${ext}`
const folder = () => join(fileURLToPath(phone.cache), 'show-control-waves')
const peaks = [0, 0.123456, 0.5, 1]
beforeEach(startPhone); afterEach(stopPhone)

it('draws a wave once, and finds it again after the app was closed', async () => {
  const draw = jest.fn(async () => peaks); const uri = song('a')
  expect(opened().waveKept(uri, 4)).toBe(false); expect(await opened().songWave(uri, 4, draw)).toEqual([0, 0.123, 0.5, 1])
  const later = opened(); expect(later.waveKept(uri, 4)).toBe(true); expect(await later.songWave(uri, 4, draw)).toEqual([0, 0.123, 0.5, 1]); expect(draw).toHaveBeenCalledTimes(1)
  // The library moves to another folder with an update; the recording is still the same one.
  expect(later.waveKept(uri.replace('/app/', '/app-2/'), 4)).toBe(true)
})
it('never shows the wave of another recording', async () => {
  const waves = opened(); await waves.songWave(song('a'), 4, async () => peaks)
  expect(await waves.songWave(song('b'), 4, async () => [1, 1, 1, 1])).toEqual([1, 1, 1, 1]); expect(await waves.songWave(song('a'), 2, async () => [0.2, 0.4])).toEqual([0.2, 0.4])
  // A file outside the library can change under its name, so its wave is drawn every time.
  const draw = jest.fn(async () => peaks); const outside = 'file:///music/song.mp3'; await waves.songWave(outside, 4, draw); await waves.songWave(outside, 4, draw); expect(draw).toHaveBeenCalledTimes(2); expect(waves.waveKept(outside, 4)).toBe(false)
})
it.each(['', '[0.1', '[0.1,0.2]', '[0.1,0.2,0.3,"x"]', '[0.1,0.2,0.3,7]', 'null'])('draws again when the kept picture is damaged: %p', async (damaged) => {
  const waves = opened(); await waves.songWave(song('a'), 4, async () => peaks); fs.writeFileSync(join(folder(), fs.readdirSync(folder())[0]!), damaged)
  expect(await opened().songWave(song('a'), 4, async () => [1, 0, 1, 0])).toEqual([1, 0, 1, 0]); expect(await opened().songWave(song('a'), 4, async () => peaks)).toEqual([1, 0, 1, 0])
})
it('still shows the wave when the phone is full or its cache folder is emptied', async () => {
  const waves = opened(); phone.full = true; expect(await waves.songWave(song('a'), 4, async () => peaks)).toEqual([0, 0.123, 0.5, 1]); phone.full = false
  await waves.songWave(song('b'), 4, async () => peaks); fs.rmSync(folder(), { recursive: true }); expect(waves.waveKept(song('b'), 4)).toBe(false)
  expect(await waves.songWave(song('b'), 4, async () => peaks)).toEqual([0, 0.123, 0.5, 1]); expect(waves.waveKept(song('b'), 4)).toBe(true)
  await expect(waves.songWave(song('c'), 4, async () => { throw new Error('unreadable') })).rejects.toThrow('unreadable'); expect(waves.waveKept(song('c'), 4)).toBe(false)
})
it('keeps a thousand waves at most, a few megabytes, and draws none ahead once they are that many', async () => {
  const waves = opened(); await waves.songWave(song('a'), 4, async () => peaks)
  for (let index = 1; index < 1000; index += 1) fs.writeFileSync(join(folder(), `${String(index).padStart(64, '0')}-4.json`), '[0,0,0,0]')
  const full = opened(); expect(full.roomForWaves()).toBe(false); await full.songWave(song('f'), 4, async () => peaks)
  expect(fs.readdirSync(folder()).length).toBeLessThan(1000); expect(full.waveKept(song('f'), 4)).toBe(true); expect(full.roomForWaves()).toBe(true)
})
