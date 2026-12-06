// What the inventory's tooltips say, in the four languages of the original game.
// Icons: the name and description from the original inventory.swf (texts.generated.ts).
// Weapons: the original shows nothing; here the name comes from the SWF too, and the numbers are the fight engine's own
// (WEAPON_STATS, read from glad.js). The row labels below are not from the original: they are my translations.
import { ENUM_ORDER, WEAPON_STATS } from "@mybrute/engine";
import { ICON_COUNT, type Tip } from "./compose";

export type Lang = "en" | "fr" | "es" | "de";
export const LANGUAGES: readonly { code: Lang; name: string }[] = [
  { code: "en", name: "English" }, { code: "fr", name: "Français" }, { code: "es", name: "Español" }, { code: "de", name: "Deutsch" },
];
export const isLang = (s: unknown): s is Lang => LANGUAGES.some((l) => l.code === s);

/** The texts of texts.generated.ts */
export type Texts = Record<Lang, { icons: readonly { name: string; text: string }[]; weapons: readonly string[] }>;

export interface TipContent {
  title: string;
  /** an icon's description */
  text?: string;
  /** a weapon's numbers */
  stats?: { label: string; value: string }[];
  note?: string;
}

interface Labels { damage: string; tempo: string; tempoNote: string; reach: string; accuracy: string; dodge: string; parry: string; riposte: string; pierce: string; disarm: string; combo: string; thrown: string }
export const LABELS: Record<Lang, Labels> = {
  en: { damage: "Damage", tempo: "Tempo", tempoNote: "lower is faster", reach: "Reach", accuracy: "Accuracy", dodge: "Dodge", parry: "Parry", riposte: "Riposte", pierce: "Armor piercing", disarm: "Disarm", combo: "Combo", thrown: "Thrown weapon" },
  fr: { damage: "Dégâts", tempo: "Tempo", tempoNote: "plus bas = plus rapide", reach: "Allonge", accuracy: "Précision", dodge: "Esquive", parry: "Parade", riposte: "Riposte", pierce: "Pénétration d'armure", disarm: "Désarmement", combo: "Combo", thrown: "Arme de jet" },
  es: { damage: "Daño", tempo: "Tempo", tempoNote: "menor = más rápido", reach: "Alcance", accuracy: "Precisión", dodge: "Esquiva", parry: "Parada", riposte: "Contraataque", pierce: "Perforación de armadura", disarm: "Desarme", combo: "Combo", thrown: "Arma arrojadiza" },
  de: { damage: "Schaden", tempo: "Tempo", tempoNote: "niedriger = schneller", reach: "Reichweite", accuracy: "Treffsicherheit", dodge: "Ausweichen", parry: "Parade", riposte: "Gegenschlag", pierce: "Rüstungsdurchdringung", disarm: "Entwaffnen", combo: "Kombo", thrown: "Wurfwaffe" },
};

const signed = (n: number) => (n > 0 ? `+${n}%` : `−${Math.abs(n)}%`);
const capitalize = (s: string, lang: Lang) => s.charAt(0).toLocaleUpperCase(lang) + s.slice(1);

export function tipContent(tip: Tip, texts: Texts, lang: Lang): TipContent | null {
  const t = texts[lang];
  if (tip.kind === "icon") {
    const icon = tip.index >= 0 && tip.index < ICON_COUNT ? t.icons[tip.index] : undefined;
    return icon ? { title: icon.name, text: icon.text } : null;
  }
  const name = t.weapons[tip.id], stats = WEAPON_STATS[ENUM_ORDER.Weapons[tip.id]];
  if (!name || !stats) return null;
  const l = LABELS[lang];
  const rows: { label: string; value: string }[] = [{ label: l.damage, value: String(stats.damage) }, { label: l.tempo, value: String(stats.tempo) }];
  if (stats.reach) rows.push({ label: l.reach, value: String(stats.reach) });
  for (const [key, label] of [["accuracy", l.accuracy], ["dodge", l.dodge], ["parry", l.parry], ["riposte", l.riposte], ["pierce", l.pierce], ["disarm", l.disarm], ["combo", l.combo]] as const)
    if (stats[key]) rows.push({ label, value: signed(stats[key]) });
  return { title: capitalize(name, lang), stats: rows, note: stats.thrown ? `${l.thrown}. ${capitalize(l.tempo, lang)}: ${l.tempoNote}.` : `${l.tempo}: ${l.tempoNote}.` };
}
