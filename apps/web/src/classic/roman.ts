const NUMERALS: [number, string][] = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];

/** n >= 1 as a Roman numeral (divisions are shown as "Padawan II"). */
export function roman(n: number): string {
  let out = "";
  for (const [v, s] of NUMERALS) while (n >= v) { out += s; n -= v; }
  return out;
}

/** "Padawan II" for division index 1. */
export const rankLabel = (r: { name: string; division: number }) => `${r.name} ${roman(r.division + 1)}`;
