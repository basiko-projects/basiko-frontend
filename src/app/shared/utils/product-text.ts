/** Textos de producto que el catálogo no trae: se redactan a partir de sus datos */

export function fmtPrice(n: number | null | undefined): string {
  return n == null ? '—' : n.toLocaleString('es-ES', { minimumFractionDigits: 3, maximumFractionDigits: 6 });
}

export function productTypeLabel(p: any): string | null {
  const t = (p?.productType ?? p?.type ?? '').toString().toUpperCase();
  return t === 'FIXED' ? 'Precio fijo' : t === 'INDEXED' ? 'Indexado' : null;
}

function sameEnergy(p: any): number | null {
  const v = (p?.energyPeriods ?? []).map((e: any) => e.priceKwh).filter((x: any) => x != null);
  return v.length > 1 && v.every((x: number) => x === v[0]) ? v[0] : null;
}

export function describeProduct(p: any, tariffName?: string | null): string {
  if (!p) return '';
  const parts: string[] = [];
  const t = productTypeLabel(p);
  if (t === 'Indexado') parts.push('El precio de la energía se actualiza con el mercado eléctrico.');
  const same = sameEnergy(p);
  if (same != null) parts.push(`Pagas lo mismo por la energía a cualquier hora del día: ${fmtPrice(same)} €/kWh.`);
  else if ((p.energyPeriods?.length ?? 0) > 1) parts.push(`El precio de la energía cambia según la franja horaria (${p.energyPeriods.length} períodos).`);
  else if (t === 'Precio fijo') parts.push('El precio de la energía no cambia durante el contrato.');
  if (p.powerPeriods?.length) {
    const boe = p.powerPeriods.every((x: any) => x.priceKwDay == null);
    parts.push(boe ? 'La potencia se paga al precio regulado del BOE.' : `La potencia se cobra por kW contratado y día, en ${p.powerPeriods.length} períodos.`);
  }
  if (tariffName) parts.push(`Disponible para la tarifa de acceso ${tariffName}${p.providerName ? ' de ' + p.providerName : ''}.`);
  return parts.join(' ');
}
