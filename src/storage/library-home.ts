import type { MediaAsset, Show, VisualAsset } from '../domain';

/**
 * Documents keep a song's full file address, but the folder in front of the library is not ours to keep: iOS gives
 * the app a new one on an update or a restored phone, Android when the app moves to other storage. The files travel
 * along, so every address read from the database is read under today's folder.
 */
let home: string | null = null;
export function setLibraryHome(uri: string): void { home = uri.replace(/\/$/, ''); }
export function atHome<T extends MediaAsset | VisualAsset>(asset: T): T {
  const managed = /\/show-control-library(\/(?:media|visuals)\/[a-f0-9]{64}\.[a-z0-9]{1,8})$/.exec(asset.localUri)?.[1];
  return home === null || managed === undefined || asset.localUri === home + managed ? asset : { ...asset, localUri: home + managed };
}
export function showAtHome(show: Show): Show {
  const all = <T extends MediaAsset | VisualAsset>(assets: Readonly<Record<string, T>>) => Object.fromEntries(Object.entries(assets).map(([key, asset]) => [key, atHome(asset)]));
  return { ...show, media: all(show.media), visualAssets: all(show.visualAssets ?? {}) };
}
