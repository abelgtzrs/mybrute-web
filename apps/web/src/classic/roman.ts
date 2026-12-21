const NUMERALS: [number, string][] = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];

/** n >= 1 as a Roman numeral (divisions are shown as "Padawan II"). */
export function roman(n: number): string {
  let out = "";
  for (const [v, s] of NUMERALS) while (n >= v) { out += s; n -= v; }
  return out;
}

/** "Padawan II" for division index 1; at the top rank "Rank 24, tier 3 II" (divisions count within the legend tier). */
export const rankLabel = (r: { name: string; division: number; tier?: number | null }) =>
  `${r.name}${r.tier == null ? "" : `, tier ${r.tier}`} ${roman(r.division + 1)}`;
