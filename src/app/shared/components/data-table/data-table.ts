import { Component, Input, Output, EventEmitter, TemplateRef, ElementRef, inject } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Icon } from '../icon/icon';

export interface DataTableColumn {
  key: string;
  label: string;
  align?: 'left' | 'center' | 'right';
  width?: string;
  filterIcon?: boolean;
  filterActive?: boolean;
}

export interface SortOption {
  label: string;
  value: string;
}

@Component({
  selector: 'app-data-table',
  standalone: true,
  imports: [NgTemplateOutlet, FormsModule, Icon],
  templateUrl: './data-table.html',
  host: { class: 'block scroll-mt-6' },
})
export class DataTableComponent {
  @Input() title = '';
  @Input() subtitle = '';
  @Input() columns: DataTableColumn[] = [];
  @Input() rows: any[] = [];
  @Input() total = 0;
  @Input() page = 1;
  @Input() pageSize = 10;
  @Input() loading = false;
  @Input() searchable = true;
  @Input() sortOptions: SortOption[] = [];
  @Input() rowTemplate!: TemplateRef<any>;
  @Input() emptyMessage = 'No hay datos disponibles';
  /** Mensaje cuando no hay resultados por culpa de la búsqueda o de un filtro activo (si no se da, se usa emptyMessage) */
  @Input() emptyFilteredMessage = '';
  /** Filtros que viven fuera de la tabla (p. ej. rango de fechas de la página) */
  @Input() extraFiltersActive = false;

  get hasActiveFilters(): boolean {
    return this.extraFiltersActive || !!this.searchValue?.trim() || this.columns.some(c => !!c.filterActive);
  }
  @Input() stickyFirstColumn = false;
  /** Muestra el campo «Ir a página» en el pie (desactivar si la página pone su propia acción ahí) */
  @Input() showGoToPage = true;
  /** Estilo visual: 'list' = lista limpia sin tarjeta (el de todo el portal); 'card' = tabla dentro de una tarjeta */
  @Input() look: 'card' | 'list' = 'list';

  @Output() pageChange       = new EventEmitter<number>();
  @Output() searchChange     = new EventEmitter<string>();
  @Output() sortChange       = new EventEmitter<string>();
  @Output() pageSizeChange   = new EventEmitter<number>();
  @Output() filterIconClick  = new EventEmitter<{ key: string; event: Event }>();

  searchValue   = '';
  sortValue     = '';
  pageSizeValue = this.pageSize;
  goToPageValue: number | null = null;
  readonly skeletonRows    = [1, 2, 3, 4, 5, 6, 7, 8];
  readonly pageSizeOptions = [1, 10, 20, 50, 100];

  get totalPages(): number { return Math.max(1, Math.ceil(this.total / this.pageSize)); }
  get fromCount():  number { return this.total === 0 ? 0 : (this.page - 1) * this.pageSize + 1; }
  get toCount():    number { return Math.min(this.page * this.pageSize, this.total); }

  formatCount(n: number): string {
    return n.toLocaleString('es-ES');
  }

  pageList(): (number | string)[] {
    const t = this.totalPages, c = this.page;
    if (t <= 7) return Array.from({ length: t }, (_, i) => i + 1);
    const r: (number | string)[] = [1];
    if (c > 3)     r.push('...');
    for (let p = Math.max(2, c - 1); p <= Math.min(t - 1, c + 1); p++) r.push(p);
    if (c < t - 2) r.push('...');
    if (t > 1)     r.push(t);
    return r;
  }

  goTo(p: number) { if (p >= 1 && p <= this.totalPages) { this.pageChange.emit(p); this.revealTop(); } }
  onGoToPage() {
    if (this.goToPageValue != null) this.goTo(this.goToPageValue);
    this.goToPageValue = null;
  }
  prev() { if (this.page > 1)               { this.pageChange.emit(this.page - 1); this.revealTop(); } }
  next() { if (this.page < this.totalPages) { this.pageChange.emit(this.page + 1); this.revealTop(); } }

  /** Al cambiar de página, si el principio de la tabla quedó arriba, sube con suavidad hasta él */
  private host = inject(ElementRef<HTMLElement>);
  private revealTop() {
    const el = this.host.nativeElement as HTMLElement;
    if (el.getBoundingClientRect().top < 0) {
      const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    }
  }
  onSearch() { this.searchChange.emit(this.searchValue); }
  onSort()   { this.sortChange.emit(this.sortValue); }
  onPageSizeChange() { this.pageSizeChange.emit(+this.pageSizeValue); }

  onFilterIconClick(key: string, event: Event) {
    event.stopPropagation();
    this.filterIconClick.emit({ key, event });
  }

  filterBtnClasses(active: boolean): string {
    const base = 'w-5 h-5 rounded-lg shrink-0 border-none bg-transparent inline-flex items-center justify-center cursor-pointer transition-all p-0 [&_.pi]:text-[0.72rem]';
    return active
      ? `${base} bg-sx-primary-bg text-sx-primary`
      : `${base} text-sx-text-3 hover:bg-sx-surface-2 hover:text-sx-primary`;
  }

  pgBtnClasses(active: boolean): string {
    const base = 'min-w-7 h-7 px-1 rounded-full border-none text-xs font-medium cursor-pointer inline-flex items-center justify-center transition-[background-color,color,transform] duration-200 shrink-0 active:scale-95 disabled:opacity-[0.28] disabled:cursor-not-allowed';
    return active
      ? `${base} bg-sx-primary text-white shadow-[0_6px_16px_-6px_var(--sx-primary-glow)]`
      : `${base} bg-transparent text-sx-text-2 enabled:hover:bg-[rgba(10,20,40,0.06)] enabled:hover:text-sx-text`;
  }

  readonly pgNavClasses = 'w-[26.33px] h-[25.26px] rounded border border-sx-border bg-sx-surface-2 text-sx-text text-xs font-medium cursor-pointer inline-flex items-center justify-center p-0 transition-all shrink-0 disabled:opacity-[0.28] disabled:cursor-not-allowed enabled:hover:border-sx-primary enabled:hover:text-sx-primary';
}
