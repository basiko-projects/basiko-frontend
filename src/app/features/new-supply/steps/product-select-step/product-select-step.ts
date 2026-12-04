import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject, signal } from '@angular/core';
import { ServiceTariffProduct } from '../../../../core/models/service.model';
import { ServicesService } from '../../../../core/services/services.service';
import { BasikoLoader } from '../../../../shared/components/basiko-loader/basiko-loader';
import { Icon } from '../../../../shared/components/icon/icon';

export type EligibleProduct = ServiceTariffProduct & { tariffName: string; tariffId: number };

@Component({
  selector: 'app-product-select-step',
  standalone: true,
  imports: [BasikoLoader, Icon],
  templateUrl: './product-select-step.html',
})
export class ProductSelectStep implements OnChanges {
  private svc = inject(ServicesService);

  @Input() products: EligibleProduct[] = [];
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

  closePrices() {
    this.viewingPrices.set(null);
  }
}
