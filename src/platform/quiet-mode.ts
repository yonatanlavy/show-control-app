import ShowAudio from '../../modules/show-audio';

/** What Android lets this app do about calls and notifications during a show. */
export interface QuietModeStatus {
  readonly platform: 'android' | 'ios';
  /** Android 10 or newer. iOS never lets an app switch Focus. */
  readonly supported: boolean;
  /** The performer granted Do Not Disturb access in system settings. */
  readonly accessGranted: boolean;
  /** False when the performer turned this app's own rule off in system settings. */
  readonly ruleEnabled: boolean | null;
  readonly active: boolean;
}

/** An unreadable status stays unknown (null); it is never reported as working. */
export function normalizeQuietMode(value: unknown): QuietModeStatus | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (raw.platform !== 'android' && raw.platform !== 'ios') return null;
  const supported = raw.platform === 'android' && raw.supported === true;
  const accessGranted = supported && raw.accessGranted === true;
  return {
    platform: raw.platform, supported, accessGranted,
    ruleEnabled: accessGranted && typeof raw.ruleEnabled === 'boolean' ? raw.ruleEnabled : null,
    active: accessGranted && raw.active === true,
  };
}

export async function readQuietMode(): Promise<QuietModeStatus | null> {
  try { return normalizeQuietMode(await ShowAudio.getQuietMode()); } catch { return null; }
}
