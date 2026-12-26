/** Generated from tokens.json. DESIGN.md says how to use each value; do not add feature-level values here. */

export const color = {
  canvas: "#07080B",
  surface: "#111319",
  surfaceRaised: "#1A1D25",
  surfacePressed: "#323743",
  control: "#242832",
  border: "#363C49",
  borderSubtle: "#1F232C",
  borderStrong: "#6F7889",
  text: "#F5F6F8",
  textMuted: "#ABB2BF",
  textSubtle: "#8A92A1",
  accent: "#7DB1FF",
  accentSurface: "#13233F",
  accentInk: "#08101E",
  go: "#F4F5F7",
  goPressed: "#C6CAD2",
  goInk: "#0B0D11",
  warning: "#F3BC55",
  warningSurface: "#2B2110",
  danger: "#FF7A72",
  dangerSurface: "#3A1518",
  success: "#66D9A6",
  successSurface: "#0F2B21",
  overlay: "#000000B8",
  blackout: "#000000",
  coverEdge: "#FFFFFF1A",
  transparent: "#00000000",
  purpleCanvas: "#0A0810",
  purpleSurface: "#15121E",
  purpleRaised: "#1F1A2C",
  purpleControl: "#2A2439",
  purplePressed: "#3A324D",
  purpleBorderSubtle: "#251F33",
  purpleBorder: "#433A58",
  purpleBorderStrong: "#7C7391",
  purpleAccent: "#C2A8FF",
  purpleAccentSurface: "#2B1F49",
  cobraCanvas: "#060A09",
  cobraSurface: "#0E1513",
  cobraRaised: "#16201D",
  cobraControl: "#1F2B27",
  cobraPressed: "#2D3C36",
  cobraBorderSubtle: "#1A2622",
  cobraBorder: "#33453E",
  cobraBorderStrong: "#6A7F77",
  cobraAccent: "#86E0B6",
  cobraAccentSurface: "#12302A",
  tagOrange: "#F79A56",
} as const

export const space = {
  none: 0,
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  gutter: 20,
  lg: 24,
  xl: 32,
  xxl: 48,
  xxxl: 72,
} as const

export const size = {
  control: 48,
  controlLarge: 56,
  icon: 24,
  iconStroke: 2,
  iconSmall: 20,
  dot: 8,
  track: 4,
  trackStage: 6,
  iconTile: 36,
  segment: 40,
  coverStage: 48,
  coverRow: 56,
  coverMedium: 80,
  coverLarge: 120,
  coverHero: 200,
  coverPoster: 232,
  go: 104,
  goTall: 128,
  goCompact: 96,
  nav: 60,
  contentMax: 720,
  runReadout: 264,
  runReadoutCompact: 176,
} as const

export const radius = { sm: 10, md: 14, lg: 20, xl: 28, stage: 36, round: 999 } as const

export const font = {
  family: { bodyLatin: "Geist", bodyLatinStrong: "GeistMedium", bodyHebrew: "Heebo", bodyHebrewStrong: "HeeboMedium", mono: "GeistMono", bodyFallback: "System", monoFallback: "monospace" },
  size: { micro: 12, caption: 14, body: 16, label: 17, heading: 22, title: 28, display: 40, time: 34, clockSmall: 72, clock: 104 },
  lineHeight: { micro: 16, caption: 20, body: 24, label: 22, heading: 28, title: 34, display: 44, time: 40, clockSmall: 76, clock: 108 },
  scale: { stageMax: 1.3, goMax: 1, goCueMax: 1.2 },
  tracking: { label: -0.2, heading: -0.4, title: -0.7, display: -1.4, clockSmall: -2.5, clock: -4 },
  weight: { regular: "400", semibold: "600" },
} as const

export const motion = { instant: 0, micro: 90, short: 160, exit: 200, sheet: 320 } as const
export const opacity = { disabled: 0.42, muted: 0.6, pressed: 0.82, veil: 0.74 } as const
export const press = { scale: 0.97 } as const

export const tokens = { color, space, size, radius, font, motion, opacity, press } as const
export type Tokens = typeof tokens
