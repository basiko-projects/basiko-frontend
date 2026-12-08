/** Fecha local como 'YYYY-MM-DD'. No usar toISOString(): pasa a UTC y en España resta un día a medianoche. */
export function toDateParam(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
