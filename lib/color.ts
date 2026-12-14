// Smart dark mode is `filter: invert(1) hue-rotate(180deg)` on <html>, which
// also transforms any colour the user picks. Pre-compensating means the
// user sees the colour they chose. Pure maths, so it is unit-testable.

type Vec3 = [number, number, number];
type Mat3 = [Vec3, Vec3, Vec3];

// hue-rotate(180deg) matrix from the Filter Effects spec (cos = -1, sin = 0).
const HUE_180: Mat3 = [
  [-0.574, 1.43, 0.144],
  [0.426, 0.43, 0.144],
  [0.426, 1.43, -0.856],
];

function invert3(m: Mat3): Mat3 {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [
    [A / det, -(b * i - c * h) / det, (b * f - c * e) / det],
    [B / det, (a * i - c * g) / det, -(a * f - c * d) / det],
    [C / det, -(a * h - b * g) / det, (a * e - b * d) / det],
  ];
}

const HUE_180_INVERSE = invert3(HUE_180);

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const apply = (m: Mat3, v: Vec3): Vec3 =>
  [0, 1, 2].map((r) => m[r]![0] * v[0] + m[r]![1] * v[1] + m[r]![2] * v[2]) as Vec3;

function parseHex(hex: string): Vec3 | null {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m?.[1]) return null;
  const n = Number.parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function toHex(v: Vec3): string {
  return `#${v.map((c) => Math.round(clamp(c) * 255).toString(16).padStart(2, '0')).join('')}`;
}

/** What smart dark mode turns `hex` into on screen. */
export function smartDarkResult(hex: string): string {
  const v = parseHex(hex);
  if (!v) return hex;
  return toHex(apply(HUE_180, v.map((c) => 1 - c) as Vec3).map(clamp) as Vec3);
}

/**
 * The colour to put in CSS so it shows as `hex` under smart dark mode.
 * Exact for most colours; very saturated ones land as close as the filter allows.
 */
export function compensateForSmartDark(hex: string): string {
  const v = parseHex(hex);
  if (!v) return hex;
  return toHex(apply(HUE_180_INVERSE, v).map((c) => 1 - c) as Vec3);
}
