import { $ } from "./shared";

export const PALETTE_KEYS = [
  "surface",
  "legend",
  "rim",
  "base",
  "key",
  "accent",
] as const;
export type PaletteKey = (typeof PALETTE_KEYS)[number];

export type Appearance = {
  paletteOn: boolean;
  colors: Record<PaletteKey, string>;
  form: "auto" | "circle" | "soft" | "square" | "pill";
  opacity: number;
  border: number;
  label: number;
  hidden: string[];
  keysOn: boolean;
};

export type Comfort = {
  deadzone: number;
  diagonal: number;
  fourWay: boolean;
  floating: boolean;
  wideHit: boolean;
  slideOff: boolean;
  slideButtons: boolean;
  vibrate: boolean;
  wake: boolean;
  orientation: boolean;
  turbo: boolean;
  turboRate: number;
  turboButtons: string[];
  scale: number;
};

export const defaultAppearance: Appearance = {
  paletteOn: false,
  colors: {
    surface: "#e5edf5",
    legend: "#2e3440",
    rim: "#526781",
    base: "#c9daea",
    key: "#f7fcff",
    accent: "#8fdfed",
  },
  form: "auto",
  opacity: 100,
  border: 2,
  label: 100,
  hidden: [],
  keysOn: false,
};

export const defaultComfort: Comfort = {
  deadzone: 18,
  diagonal: 42,
  fourWay: false,
  floating: false,
  wideHit: false,
  slideOff: false,
  slideButtons: false,
  vibrate: false,
  wake: false,
  orientation: false,
  turbo: false,
  turboRate: 8,
  turboButtons: ["A", "B", "X", "Y", "L1", "L2", "R1", "R2"],
  scale: 100,
};

const FORMS: Appearance["form"][] = [
  "auto",
  "circle",
  "soft",
  "square",
  "pill",
];
const paletteVars: Record<PaletteKey, string> = {
  surface: "--surface",
  legend: "--legend",
  rim: "--rim",
  base: "--base",
  key: "--key",
  accent: "--accent",
};

const clamp = (v: number, min: number, max: number, fallback: number) =>
  Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;

function read(key: string): Record<string, unknown> | undefined {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return undefined;
    const value = JSON.parse(raw);
    return value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

export function loadAppearance(): Appearance {
  const saved = read("diseno");
  if (!saved) return structuredCopy(defaultAppearance);
  const savedColors = (
    saved.colors && typeof saved.colors === "object" ? saved.colors : {}
  ) as Record<string, unknown>;
  const colors = { ...defaultAppearance.colors };
  for (const key of PALETTE_KEYS) {
    const value = savedColors[key];
    if (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value))
      colors[key] = value;
  }
  const hidden = Array.isArray(saved.hidden)
    ? saved.hidden.filter((v): v is string => typeof v === "string")
    : [];
  return {
    paletteOn: saved.paletteOn === true,
    colors,
    form: FORMS.includes(saved.form as Appearance["form"])
      ? (saved.form as Appearance["form"])
      : defaultAppearance.form,
    opacity: clamp(
      Number(saved.opacity),
      30,
      100,
      defaultAppearance.opacity,
    ),
    border: clamp(Number(saved.border), 1, 8, defaultAppearance.border),
    label: clamp(Number(saved.label), 70, 160, defaultAppearance.label),
    hidden,
    keysOn: saved.keysOn === true,
  };
}

export function saveAppearance(a: Appearance) {
  localStorage.setItem("diseno", JSON.stringify(a));
}

export function loadComfort(): Comfort {
  const saved = read("comodidad") ?? {};
  return {
    deadzone: clamp(Number(saved.deadzone), 5, 45, defaultComfort.deadzone),
    diagonal: clamp(Number(saved.diagonal), 20, 80, defaultComfort.diagonal),
    fourWay: saved.fourWay === true,
    floating: saved.floating === true,
    wideHit: saved.wideHit === true,
    slideOff: saved.slideOff === true,
    slideButtons: saved.slideButtons === true,
    vibrate: saved.vibrate === true,
    wake: saved.wake === true,
    orientation: saved.orientation === true,
    turbo: saved.turbo === true,
    turboRate: clamp(
      Number(saved.turboRate),
      2,
      15,
      defaultComfort.turboRate,
    ),
    turboButtons: Array.isArray(saved.turboButtons)
      ? defaultComfort.turboButtons.filter((key) => (saved.turboButtons as unknown[]).includes(key))
      : [...defaultComfort.turboButtons],
    scale: clamp(Number(saved.scale), 70, 140, defaultComfort.scale),
  };
}

export function saveComfort(c: Comfort) {
  localStorage.setItem("comodidad", JSON.stringify(c));
}

export function seedPaletteFromGame(a: Appearance) {
  const computed = getComputedStyle($("game"));
  for (const key of PALETTE_KEYS) {
    const value = computed.getPropertyValue(paletteVars[key]).trim();
    if (/^#[0-9a-f]{6}$/i.test(value)) a.colors[key] = value.toLowerCase();
  }
}

export function applyAppearance(a: Appearance) {
  const game = $("game");
  const board = $("board");
  for (const key of PALETTE_KEYS) {
    if (a.paletteOn) game.style.setProperty(paletteVars[key], a.colors[key]);
    else game.style.removeProperty(paletteVars[key]);
  }
  board.dataset.form = a.form;
  board.style.setProperty("--controls-opacity", String(a.opacity / 100));
  board.style.setProperty("--border-width", a.border + "px");
  board.style.setProperty("--label-scale", String(a.label / 100));
  for (const piece of board.querySelectorAll<HTMLElement>(".piece")) {
    const key = piece.dataset.piece || "";
    piece.classList.toggle("oculto", a.hidden.includes(key));
  }
}

function structuredCopy<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}
