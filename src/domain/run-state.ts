export type RunMode =
  | 'editing'
  | 'rehearsal'
  | 'preflight'
  | 'armed'
  | 'running'
  | 'paused'
  | 'fading'
  | 'complete'
  | 'interrupted'
  | 'fault'
  | 'recovery';

export type RunAction =
  | 'REHEARSE'
  | 'PREFLIGHT'
  | 'ARM'
  | 'GO'
  | 'PAUSE'
  | 'RESUME'
  | 'PANIC'
  | 'FINISH'
  | 'INTERRUPT'
  | 'FAULT'
  | 'RECOVER'
  | 'EXIT';

// Panic is accepted in every live mode. A repeated press, or a press after the
// audio already stopped, never throws; it keeps the safe mode it is in.
const transitions: Record<RunMode, Partial<Record<RunAction, RunMode>>> = {
  editing: { REHEARSE: 'rehearsal', PREFLIGHT: 'preflight' },
  rehearsal: { PREFLIGHT: 'preflight', EXIT: 'editing' },
  preflight: { ARM: 'armed', EXIT: 'editing' },
  armed: { GO: 'running', PANIC: 'fading', INTERRUPT: 'interrupted', FAULT: 'fault', EXIT: 'editing' },
  running: { PAUSE: 'paused', PANIC: 'fading', FINISH: 'complete', INTERRUPT: 'interrupted', FAULT: 'fault', RECOVER: 'recovery' },
  paused: { RESUME: 'running', PANIC: 'fading', INTERRUPT: 'interrupted', FAULT: 'fault', RECOVER: 'recovery' },
  fading: { PANIC: 'fading', FINISH: 'complete', INTERRUPT: 'interrupted', FAULT: 'fault', RECOVER: 'recovery' },
  // The Run screen keeps Panic after the last cue; a late press stays complete.
  complete: { PANIC: 'complete', EXIT: 'editing' },
  interrupted: { PANIC: 'interrupted', RECOVER: 'recovery', EXIT: 'editing' },
  fault: { PANIC: 'fault', RECOVER: 'recovery', EXIT: 'editing' },
  recovery: { RESUME: 'running', PANIC: 'fading', FINISH: 'complete', INTERRUPT: 'interrupted', FAULT: 'fault', EXIT: 'editing' },
};

export function transitionRunState(mode: RunMode, action: RunAction): RunMode {
  const next = transitions[mode][action];
  if (!next) throw new Error(`Invalid run transition: ${mode} + ${action}`);
  return next;
}

export function isLiveMode(mode: RunMode): boolean {
  return ['armed', 'running', 'paused', 'fading', 'interrupted', 'fault', 'recovery'].includes(mode);
}
