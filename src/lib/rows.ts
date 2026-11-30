/** Helpers for the loose rows the Supabase JS client returns. */

export type Row = Record<string, unknown>;

export const str = (value: unknown, fallback = ''): string => (typeof value === 'string' ? value : fallback);

export const num = (value: unknown): number => (typeof value === 'number' ? value : Number(value) || 0);

export function rowOf(value: unknown): Row | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Row) : null;
}

export function rowsOf(value: unknown): Row[] {
  if (!Array.isArray(value)) return [];
  return value.filter((r): r is Row => typeof r === 'object' && r !== null);
}

/** Embedded relations can come back as an object or a one-item array. */
export function embedded(value: unknown): Row | null {
  return rowOf(Array.isArray(value) ? value[0] : value);
}

export function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}
