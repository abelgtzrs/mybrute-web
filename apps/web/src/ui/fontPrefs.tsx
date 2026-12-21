import { useState } from "react";

/**
 * Font size and families for this browser only (saved in localStorage), so an admin can try type choices live.
 * The first option of each list is the site's default and is already loaded by index.html; others load on demand.
 */
type Font = { name: string; stack: string; google?: string };

export const DISPLAY_FONTS: Font[] = [
  { name: "Grenze", stack: '"Grenze", Georgia, serif' },
  { name: "Lilita One", stack: '"Lilita One", "Arial Rounded MT Bold", sans-serif', google: "Lilita+One" },
  { name: "Bree Serif", stack: '"Bree Serif", Georgia, serif', google: "Bree+Serif" },
  { name: "Oswald", stack: '"Oswald", "Arial Narrow", sans-serif', google: "Oswald:wght@600" },
];
export const BODY_FONTS: Font[] = [
  { name: "Alegreya Sans", stack: '"Alegreya Sans", "Segoe UI", system-ui, sans-serif' },
  { name: "Nunito", stack: '"Nunito", "Segoe UI", system-ui, sans-serif', google: "Nunito:wght@400;600;700;800" },
  { name: "Source Sans 3", stack: '"Source Sans 3", "Segoe UI", system-ui, sans-serif', google: "Source+Sans+3:wght@400;600;700;800" },
  { name: "Lora", stack: '"Lora", Georgia, serif', google: "Lora:wght@400;500;600;700" },
];
export const SIZES = [0.9, 1, 1.1, 1.2, 1.3];

type Prefs = { display: string; body: string; scale: number };
const KEY = "mb_fonts";
const DEFAULTS: Prefs = { display: DISPLAY_FONTS[0].name, body: BODY_FONTS[0].name, scale: 1 };

function load(): Prefs {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return DEFAULTS; }
}

function loadGoogle(font: Font) {
  if (!font.google || document.querySelector(`link[data-font="${font.name}"]`)) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?family=${font.google}&display=swap`;
  link.dataset.font = font.name;
  document.head.appendChild(link);
}

/** Puts the saved choices on the page; main.tsx calls it once before the app renders. */
export function applyFontPrefs(p: Prefs = load()) {
  const root = document.documentElement.style;
  const display = DISPLAY_FONTS.find((f) => f.name === p.display) ?? DISPLAY_FONTS[0];
  const body = BODY_FONTS.find((f) => f.name === p.body) ?? BODY_FONTS[0];
  loadGoogle(display);
  loadGoogle(body);
  root.setProperty("--font-display", display.stack);
  root.setProperty("--font-body", body.stack);
  root.setProperty("--font-scale", String(p.scale));
}

/** A "Fonts" button that opens size and family pickers; changes show at once and are kept on this browser. */
export function FontSettings() {
  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState(load);
  const change = (next: Prefs) => {
    setPrefs(next);
    localStorage.setItem(KEY, JSON.stringify(next));
    applyFontPrefs(next);
  };
  return (
    <div className="font-settings">
      <button type="button" className="btn ghost" aria-expanded={open} onClick={() => setOpen((o) => !o)}>Fonts</button>
      {open && (
        <div className="font-settings-body">
          <label>Text size
            <select value={prefs.scale} onChange={(e) => change({ ...prefs, scale: Number(e.target.value) })}>
              {SIZES.map((s) => <option key={s} value={s}>{Math.round(s * 100)}%</option>)}
            </select>
          </label>
          <label>Headings
            <select value={prefs.display} onChange={(e) => change({ ...prefs, display: e.target.value })}>
              {DISPLAY_FONTS.map((f) => <option key={f.name}>{f.name}</option>)}
            </select>
          </label>
          <label>Text
            <select value={prefs.body} onChange={(e) => change({ ...prefs, body: e.target.value })}>
              {BODY_FONTS.map((f) => <option key={f.name}>{f.name}</option>)}
            </select>
          </label>
          <button type="button" className="btn ghost small" onClick={() => change(DEFAULTS)}>Reset</button>
          <p className="muted small">Only on this browser.</p>
        </div>
      )}
    </div>
  );
}
