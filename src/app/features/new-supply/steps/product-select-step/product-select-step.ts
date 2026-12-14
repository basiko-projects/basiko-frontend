import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject, signal } from '@angular/core';
import { ServiceTariffProduct } from '../../../../core/models/service.model';
import { ServicesService } from '../../../../core/services/services.service';
import { ProvidersService } from '../../../../core/services/providers.service';
import { BasikoLoader } from '../../../../shared/components/basiko-loader/basiko-loader';
import { Icon } from '../../../../shared/components/icon/icon';
import { NgTemplateOutlet } from '@angular/common';
import { ToBody } from '../../../../shared/utils/to-body.directive';
import { environment } from '../../../../../environments/environment';

export type EligibleProduct = ServiceTariffProduct & { tariffName: string; tariffId: number };

@Component({
  selector: 'app-product-select-step',
  standalone: true,
  imports: [BasikoLoader, Icon, NgTemplateOutlet, ToBody],
  templateUrl: './product-select-step.html',
})
export class ProductSelectStep implements OnChanges {
  private svc = inject(ServicesService);

  /** El listado de productos elegibles no siempre trae providerLogoUrl: el logo se completa con el
   *  catálogo de proveedores (el mismo que pinta la página Proveedores), por id o, si falta, por nombre. */
  private providerLogos = signal<{ byId: Map<string, string>; byName: Map<string, string> }>({ byId: new Map(), byName: new Map() });
  constructor() {
    inject(ProvidersService).getAll().subscribe({
      next: list => {
        const byId = new Map<string, string>(), byName = new Map<string, string>();
        for (const pr of list ?? []) if (pr.logoUrl) { byId.set(String(pr.id), pr.logoUrl); byName.set(this.norm(pr.name), pr.logoUrl); }
        this.providerLogos.set({ byId, byName });
      },
      error: () => {},
    });
  }
  private norm(s?: string | null) { return (s ?? '').trim().toLowerCase(); }
  /** Direcciones posibles del logo, de la más fiable a la menos. Si una falla al cargar se prueba la
   *  siguiente; las relativas (/uploads/...) se resuelven contra el servidor de la API, no contra el portal. */
  private logoCandidates(p: EligibleProduct): string[] {
    const m = this.providerLogos();
    const raw = [p.providerId ? m.byId.get(String(p.providerId)) : undefined, m.byName.get(this.norm(p.providerName)), p.providerLogoUrl];
    const out: string[] = [];
    for (const u of raw) {
      if (!u) continue;
      for (const c of this.resolveUrl(u)) if (!out.includes(c)) out.push(c);
    }
    return out;
  }
  private resolveUrl(u: string): string[] {
    u = u.trim();
    if (/^(https?:|data:|blob:)/i.test(u)) return [u];
    if (u.startsWith('//')) return ['https:' + u];
    const api = new URL(environment.apiUrl);
    const path = u.replace(/^\/+/, '');
    // primero contra la raíz del servidor, luego contra la ruta base de la API (p. ej. /suminex/)
    const base = api.pathname.replace(/\/api\/?$/, '/').replace(/\/+$/, '/');
    return [`${api.origin}/${path}`, `${api.origin}${base}${path}`, `${api.origin}${api.pathname.replace(/\/+$/, '')}/${path}`];
  }
  private logoTry = signal<Record<number, number>>({});
  logoFor(p: EligibleProduct): string | null {
    const c = this.logoCandidates(p);
    return c[this.logoTry()[p.id] ?? 0] ?? null;
  }
  logoError(p: EligibleProduct) {
    const url = this.logoFor(p);
    console.warn('[Basiko] No carga el logo del proveedor', p.providerName, url);
    this.logoTry.update(m => ({ ...m, [p.id]: (m[p.id] ?? 0) + 1 }));
  }


  @Input() products: EligibleProduct[] = [];
  /** Gas: cada tarjeta es una tarifa (no hay productos). Precio de energía €/kWh y término fijo €/día del gas-detail. */
  @Input() isGas = false;
  @Input() loading = false;
  @Input() error = '';
  /** Producto ya elegido (al volver a editar desde la revisión) */
  @Input() initialProductId: number | null = null;
  @Output() select = new EventEmitter<number>();

  /** Filtro por tarifa (ej. 2.0TD/3.0TD/6.1TD) — solo tiene sentido en alta manual, cuando hay más de una
   *  tarifa entre los productos elegibles. En automática el OCR ya deja una sola tarifa, así que no aparece. */
  selectedTariff = signal<string | null>(null);

  /** Selección pendiente dentro de las cards — se confirma con el botón "Continuar", no al primer click. */
  pendingProductId = signal<number | null>(null);

  /** Producto cuyo desglose de precios (energyPeriods/powerPeriods) se está mostrando en el modal "Ver precios". */
  viewingPrices = signal<EligibleProduct | null>(null);
  loadingPrices = signal<number | null>(null);
  pricesError = signal('');

  ngOnChanges(changes: SimpleChanges) {
    if (changes['products']) {
      this.selectedTariff.set(null);
      const keep = this.initialProductId != null && this.products.some(p => p.id === this.initialProductId);
      this.pendingProductId.set(keep ? this.initialProductId : null);
    }
  }

  get tariffOptions(): string[] {
    return Array.from(new Set(this.products.map(p => p.tariffName)));
  }

  get filteredProducts(): EligibleProduct[] {
    const tariff = this.selectedTariff();
    return tariff ? this.products.filter(p => p.tariffName === tariff) : this.products;
  }

  cardClasses(selected: boolean): string {
    const base = 'sx-choice gap-3 p-5! rounded-2xl!';
    return selected ? `${base} is-selected` : base;
  }

  confirm() {
    const id = this.pendingProductId();
    if (id === null) return;
    this.select.emit(id);
  }

  showPrices(event: Event, p: EligibleProduct) {
    event.stopPropagation();
    this.pricesError.set('');
    this.loadingPrices.set(p.id);
    if (this.isGas) {
      this.svc.getGasDetail(p.tariffId).subscribe({
        next: d => {
          this.loadingPrices.set(null);
          this.viewingPrices.set({
            ...p,
            name: d.name || p.name,
            energyPeriods: [{ period: 'P1', priceKwh: d.marginKwh, baseValue: null }],
            powerPeriods:  d.fixedTermDay != null ? [{ period: 'P1', priceKwDay: d.fixedTermDay }] : [],
          });
        },
        error: () => {
          this.loadingPrices.set(null);
          this.pricesError.set('No se pudo cargar el precio de la tarifa.');
        },
      });
      return;
    }
    this.svc.getProductById(p.tariffId, p.id).subscribe({
      next: detail => {
        this.loadingPrices.set(null);
        this.viewingPrices.set({ ...p, ...detail });
      },
      error: () => {
        this.loadingPrices.set(null);
        this.pricesError.set('No se pudo cargar el desglose de precios.');
      },
    });
  }


  initials(name?: string | null): string {
    return (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  }

  /** Elegir el producto desde su ficha */
  chooseFromPrices(p: EligibleProduct) { this.pendingProductId.set(p.id); this.closePrices(); }

  fmt(n: number | null | undefined): string {
    return n == null ? '—' : n.toLocaleString('es-ES', { minimumFractionDigits: 3, maximumFractionDigits: 6 });
  }
  /** Si la energía cuesta lo mismo en todos los períodos, ese precio */
  sameEnergy(p: any): number | null {
    const v = (p.energyPeriods ?? []).map((e: any) => e.priceKwh).filter((x: any) => x != null);
    return v.length > 1 && v.every((x: number) => x === v[0]) ? v[0] : null;
  }
  typeLabel(p: any): string | null {
    const t = (p.productType ?? p.type ?? '').toString().toUpperCase();
    return t === 'FIXED' ? 'Precio fijo' : t === 'INDEXED' ? 'Indexado' : null;
  }
  validLabel(p: any): string | null {
    if (!p.validUntil) return null;
    return 'Hasta ' + new Date(p.validUntil).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  /** El catálogo no trae descripción: se redacta a partir de los datos del producto */
  describe(p: any): string {
    if (this.isGas) {
      const kwh  = p.energyPeriods?.[0]?.priceKwh;
      const fijo = p.powerPeriods?.[0]?.priceKwDay;
      const parts = [this.typeLabel(p) === 'Indexado'
        ? 'El precio del gas se actualiza con el mercado.'
        : 'El precio del gas no cambia durante el contrato.'];
      if (kwh != null)  parts.push(`Energía: ${this.fmt(kwh)} €/kWh.`);
      if (fijo != null) parts.push(`Término fijo: ${this.fmt(fijo)} €/día.`);
      parts.push(`Disponible para la tarifa de gas ${p.tariffName}${p.providerName ? ' de ' + p.providerName : ''}.`);
      return parts.join(' ');
    }
    const parts: string[] = [];
    const t = this.typeLabel(p);
    if (t === 'Indexado') parts.push('El precio de la energía se actualiza con el mercado eléctrico.');
    const same = this.sameEnergy(p);
    if (same != null) parts.push(`Pagas lo mismo por la energía a cualquier hora del día: ${this.fmt(same)} €/kWh.`);
    else if ((p.energyPeriods?.length ?? 0) > 1) parts.push(`El precio de la energía cambia según la franja horaria (${p.energyPeriods.length} períodos).`);
    else if (t === 'Precio fijo') parts.push('El precio de la energía no cambia durante el contrato.');
    if (p.powerPeriods?.length) {
      const boe = p.powerPeriods.every((x: any) => x.priceKwDay == null);
      parts.push(boe ? 'La potencia se paga al precio regulado del BOE.' : `La potencia se cobra por kW contratado y día, en ${p.powerPeriods.length} períodos.`);
    }
    parts.push(`Disponible para la tarifa de acceso ${p.tariffName}${p.providerName ? ' de ' + p.providerName : ''}.`);
    return parts.join(' ');
  }

  closePrices() {
    this.viewingPrices.set(null);
  }
}
