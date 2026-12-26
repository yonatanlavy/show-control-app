import { render } from '@testing-library/react-native'
import { Image, StyleSheet } from 'react-native'
import { SafeAreaInsetsContext } from 'react-native-safe-area-context'
import { StageCover } from '../StageCover'

const cues = Object.fromEntries(['a', 'b', 'c'].map((id) => [id, { type: 'audio', name: 'Song ' + id, artworkAssetId: 'art-' + id }]))
const assets = Object.fromEntries(['a', 'b', 'c'].map((id) => ['art-' + id, { id: 'art-' + id, kind: 'image' as const, mimeType: 'image/png', width: 10, height: 10, checksumSha256: id.repeat(64), localUri: `file:///covers/${id}.png`, bytes: 10 }]))
const stage = (id: string | undefined, nextId: string) => <SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}><StageCover id={id} nextId={nextId} cues={cues} order={['a', 'b', 'c']} assets={assets} title="Ready" extent={200} /></SafeAreaInsetsContext.Provider>
const hidden = { includeHiddenElements: true }

it('has the cover of the next song loaded behind the one on stage, and only shows it at GO', () => {
  const screen = render(stage('a', 'b')); const covers = () => screen.UNSAFE_getAllByType(Image).map((image) => (image.props as { source: { uri: string } }).source.uri)
  const opacity = (id: string) => StyleSheet.flatten(screen.getByTestId(id, hidden).props.style as object | undefined) as { opacity?: number } | undefined
  expect(covers()).toEqual(['file:///covers/a.png', 'file:///covers/b.png']); expect(opacity('cover-next')?.opacity).toBe(0); expect(opacity('cover-now')?.opacity).toBeUndefined()
  const next = screen.getByTestId('cover-next', hidden)
  screen.rerender(stage('b', 'c')); expect(covers()).toEqual(['file:///covers/b.png', 'file:///covers/c.png'])
  // The very tile that waited: nothing is read from the phone at GO.
  expect(screen.getByTestId('cover-now', hidden)).toBe(next); expect(screen.getByTestId('cover-now', hidden).props.style).toBeUndefined()
})
it('shows one cover for the last song and for a song that comes twice in a row, and goes back without loading again', () => {
  const screen = render(stage('c', '')); expect(screen.UNSAFE_getAllByType(Image)).toHaveLength(1)
  screen.rerender(stage('c', 'c')); expect(screen.UNSAFE_getAllByType(Image)).toHaveLength(1)
  const now = screen.getByTestId('cover-now', hidden); screen.rerender(stage('b', 'c')); expect(screen.getByTestId('cover-next', hidden)).toBe(now)
  screen.rerender(stage(undefined, 'a')); expect(screen.queryByTestId('cover-now', hidden)).toBeNull(); expect(screen.UNSAFE_getAllByType(Image)).toHaveLength(1)
})
