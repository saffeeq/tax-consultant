import kerala from "./data/da-kerala.json";

export interface DaScale {
  name: string;
  /** Fraction of basic pay for each salary month, March to February. */
  rates: number[];
}

export interface DaTable {
  state: string;
  years: Record<string, DaScale[]>;
}

export const bundledDaTables: DaTable[] = [kerala as DaTable];

export function daScales(tables: DaTable[], state: string, fy: string): DaScale[] {
  return tables.find((t) => t.state === state)?.years[fy] ?? [];
}
