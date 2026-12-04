import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { toDateParam } from '../../shared/utils/date-param';
import { downloadXlsx } from '../../shared/utils/xlsx';
import { FormsModule } from '@angular/forms';
import { forkJoin, of } from 'rxjs';
import { finalize, map, switchMap } from 'rxjs/operators';
import { SuppliesService } from '../../core/services/supplies.service';
import { Supply, SupplyStatus, CategoryCode, ExternalSubmissionStatus } from '../../core/models/supply.model';
import { SelectModule } from 'primeng/select';
import { DatePickerModule } from 'primeng/datepicker';
import { TooltipModule } from 'primeng/tooltip';
import { ButtonModule } from 'primeng/button';
import { PopoverModule, Popover } from 'primeng/popover';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ToastModule } from 'primeng/toast';
import { ConfirmationService, MessageService } from 'primeng/api';
import { DataTableComponent, DataTableColumn } from '../../shared/components/data-table/data-table';
import { SupplyDetail } from './supply-detail/supply-detail';
import { BasikoLoader } from '../../shared/components/basiko-loader/basiko-loader';
import { Icon, IconName } from '../../shared/components/icon/icon';

@Component({
  selector: 'app-supplies',
  standalone: true,
  imports: [
    FormsModule,
    SelectModule, DatePickerModule, TooltipModule, ButtonModule, PopoverModule, ConfirmDialogModule, ToastModule,
    DataTableComponent, BasikoLoader, Icon, RouterLink, SupplyDetail,
  ],
  providers: [ConfirmationService, MessageService],
  templateUrl: './supplies.html',
})
export class SuppliesComponent implements OnInit {
  private svc     = inject(SuppliesService);
  private route   = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);
  private confirm = inject(ConfirmationService);
  private msg     = inject(MessageService);

  items:      Supply[] = [];
  total       = 0;
  totalPages  = 1;
  loading     = signal(true);

  typeLabel(t: string): string {
    const m: Record<string, string> = { LUZ: 'Luz', GAS: 'Gas', MOVIL: 'Móvil', INTERNET: 'Internet' };
    return m[t] ?? t;
  }

  // ── Exportar a Excel ────────────────────────────────────
  exporting = signal(false);

  /** Descarga en .xlsx todos los suministros que cumplen los filtros actuales (no solo la página visible) */
  exportExcel() {
    if (this.exporting()) return;
    this.exporting.set(true);
    const filters = {
      status:      this.filterStatus   ?? undefined,
      serviceType: this.filterCategory ?? undefined,
      dateFrom:    this.dateFrom ? toDateParam(this.dateFrom) : undefined,
      dateTo:      this.dateTo   ? toDateParam(this.dateTo)   : undefined,
    };
    const PAGE = 100;
    this.svc.getAll({ ...filters, page: 1, pageSize: PAGE }).pipe(
      switchMap(first => {
        const pages = Math.max(1, first.totalPages ?? Math.ceil((first.totalCount ?? 0) / PAGE));
        if (pages <= 1) return of(first.items ?? []);
        const rest = Array.from({ length: pages - 1 }, (_, i) => this.svc.getAll({ ...filters, page: i + 2, pageSize: PAGE }));
        return forkJoin(rest).pipe(map(rs => [...(first.items ?? []), ...rs.flatMap(r => r.items ?? [])]));
      }),
      finalize(() => this.exporting.set(false)),
    ).subscribe({
      next: rows => {
        if (!rows.length) {
          this.msg.add({ severity: 'info', summary: 'Nada que exportar', detail: 'No hay suministros con los filtros actuales.' });
          return;
        }
        const d = new Date();
        const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        downloadXlsx<Supply>(`suministros-${stamp}`, 'Suministros', [
          { header: 'Cliente',         value: s => s.holderName,                 width: 28 },
          { header: 'DNI / NIF',       value: s => s.holderDni,                  width: 14 },
          { header: 'Estado',          value: s => this.statusLabel(s.status),   width: 22 },
          { header: 'Colaborador',     value: s => s.userFullName,               width: 24 },
          { header: 'Tipo',            value: s => this.typeLabel(s.serviceType), width: 10 },
          { header: 'Tarifa',          value: s => s.tariffCode || s.serviceName, width: 22 },
          { header: 'Email',           value: s => s.holderEmail,                width: 28 },
          { header: 'Teléfono',        value: s => s.holderPhone,                width: 14 },
          { header: 'CUPS',            value: s => s.cups,                       width: 24 },
          { header: 'Dirección',       value: s => [s.street, s.floor, s.door].filter(Boolean).join(', '), width: 32 },
          { header: 'CP',              value: s => s.postalCode,                 width: 8 },
          { header: 'Localidad',       value: s => s.locality,                   width: 18 },
          { header: 'Provincia',       value: s => s.province,                   width: 16 },
          { header: 'Ahorro estimado', value: s => s.estimatedSavings,           width: 16, type: 'eur' },
          { header: 'Fecha de alta',   value: s => s.createdAt,                  width: 14, type: 'date' },
          { header: 'Fecha optimizado', value: s => s.optimizedAt,               width: 16, type: 'date' },
        ], rows);
      },
      error: () => this.msg.add({ severity: 'error', summary: 'Error', detail: 'No se pudo exportar. Inténtalo de nuevo.' }),
    });
  }

  initials(name: string): string {
    return (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  }
  statusDot(status: string): string {
    const m: Record<string, string> = { Optimized: 'var(--sx-green)', InProgress: '#D97706', Cancelled: 'var(--sx-red)' };
    return m[status] ?? '#94A3B8';
  }
  loadError   = '';
  page        = 1;
  pageSize    = 10;
  viewingItem = signal<Supply | null>(null);
  completingId  = signal<string | null>(null);
  completeError = signal('');
  cancellingId  = signal<string | null>(null);

  externalSubmission        = signal<ExternalSubmissionStatus | null>(null);
  loadingExternalSubmission = signal(false);
  retryingExternalSubmission = signal(false);

  filterStatus:   SupplyStatus | null = null;
  filterCategory: CategoryCode | null = null;
  dateFrom: Date | null = null;
  dateTo:   Date | null = null;

  get tableColumns(): DataTableColumn[] {
    return [
      { key: 'user',       label: 'Cliente' },
      { key: 'dni',        label: 'DNI' },
      { key: 'status',     label: 'Estado',      align: 'center', filterIcon: true, filterActive: this.filterStatus !== null },
      { key: 'commercial', label: 'Colaborador' },
      { key: 'type',       label: 'Tipo',        align: 'center', filterIcon: true, filterActive: this.filterCategory !== null },
      { key: 'detail',  label: '',           align: 'center', width: '60px' },
    ];
  }

  statusOpts = [
    { label: 'Pendiente verificación', value: 'PendingIdentityVerification' },
    { label: 'Pendiente (antiguo)',    value: 'Pending' },
    { label: 'En proceso',             value: 'InProgress' },
    { label: 'Optimizado',             value: 'Optimized' },
    { label: 'Cancelado',              value: 'Cancelled' },
  ];

  categoryOpts = [
    { label: 'Luz',      value: 'LUZ' },
    { label: 'Gas',      value: 'GAS' },
    { label: 'Móvil',    value: 'MOVIL' },
    { label: 'Internet', value: 'INTERNET' },
  ];

  ngOnInit() {
    // Los filtros pueden venir del menú lateral (?status=…&type=…)
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(q => {
      this.filterStatus   = (q.get('status') as SupplyStatus | null) ?? null;
      this.filterCategory = (q.get('type') as CategoryCode | null) ?? null;
      this.page = 1;
      this.load();
    });
  }

  load() {
    this.loading.set(true);
    this.loadError = '';
    this.svc.getAll({
      page:        this.page,
      pageSize:    this.pageSize,
      status:      this.filterStatus   ?? undefined,
      serviceType: this.filterCategory ?? undefined,
      dateFrom:    this.dateFrom ? toDateParam(this.dateFrom) : undefined,
      dateTo:      this.dateTo   ? toDateParam(this.dateTo)   : undefined,
    }).pipe(finalize(() => this.loading.set(false))).subscribe({
      next:  r => { this.items = r.items ?? []; this.total = r.totalCount ?? 0; this.totalPages = r.totalPages ?? 1; },
      error: e => {
        this.loadError = e?.status === 401
          ? 'Sin autorización. Verifica tu sesión.'
          : 'Error al cargar los suministros. Inténtalo de nuevo.';
      },
    });
  }

  search() { this.page = 1; this.load(); }
  clear()  { this.filterStatus = null; this.filterCategory = null; this.dateFrom = null; this.dateTo = null; this.search(); }

  openDetail(s: Supply) {
    this.viewingItem.set(s);
    this.completeError.set('');
    this.loadExternalSubmission(s.id);
  }

  /** GET /api/supplies/{id}/external-submission — 404 es el caso normal (proveedor sin integración), no se muestra como error */
  private loadExternalSubmission(supplyId: string) {
    this.externalSubmission.set(null);
    this.loadingExternalSubmission.set(true);
    this.svc.getExternalSubmission(supplyId).subscribe({
      next: res => { this.externalSubmission.set(res); this.loadingExternalSubmission.set(false); },
      error: () => { this.externalSubmission.set(null); this.loadingExternalSubmission.set(false); },
    });
  }

  retryExternalSubmission() {
    const s = this.viewingItem();
    if (!s || this.retryingExternalSubmission()) return;
    this.retryingExternalSubmission.set(true);
    this.svc.retryExternalSubmission(s.id).subscribe({
      next: res => {
        this.externalSubmission.set(res);
        this.retryingExternalSubmission.set(false);
      },
      error: (e) => {
        this.retryingExternalSubmission.set(false);
        this.msg.add({ severity: 'error', summary: 'Error', detail: e?.error?.message ?? 'No se pudo reintentar el envío.' });
      },
    });
  }

  onPageChange(p: number)        { this.page = p; this.load(); }
  onPageSizeChange(size: number) { this.pageSize = size; this.page = 1; this.load(); }

  onFilterIconClick(e: { key: string; event: Event }, tipoPop: Popover, estadoPop: Popover) {
    if (e.key === 'type')   tipoPop.toggle(e.event);
    if (e.key === 'status') estadoPop.toggle(e.event);
  }

  typeIcon(t: string): IconName {
    const m: Record<string, IconName> = { LUZ: 'sun', GAS: 'fire', MOVIL: 'device-phone-mobile', INTERNET: 'wifi' };
    return m[t] ?? 'bolt';
  }

  statusLabel(s: string): string {
    const m: Record<string, string> = {
      PendingIdentityVerification: 'Pendiente verificación',
      Pending:    'Pendiente',
      InProgress: 'En proceso',
      Optimized:  'Optimizado',
      Cancelled:  'Cancelado',
    };
    return m[s] ?? s;
  }

  dateFilterBtnClasses(active: boolean): string {
    const base = 'w-8.5 h-8.5 rounded-lg shrink-0 border inline-flex items-center justify-center cursor-pointer transition-all';
    return active
      ? `${base} bg-sx-primary-bg border-sx-primary text-sx-primary`
      : `${base} border-sx-border-2 bg-sx-surface text-sx-text-3 hover:bg-sx-surface-2 hover:text-sx-primary`;
  }

  /** Transiciones válidas desde cada estado — reflejan lo que el backend realmente acepta (complete solo desde InProgress, cancel en cualquier estado salvo ya cancelado) */
  statusSelectOptions(status: SupplyStatus): { label: string; value: SupplyStatus }[] {
    const opts = [{ label: this.statusLabel(status), value: status }];
    if (status === 'InProgress') opts.push({ label: 'Optimizado', value: 'Optimized' as SupplyStatus });
    if (status !== 'Cancelled') opts.push({ label: 'Cancelado', value: 'Cancelled' as SupplyStatus });
    return opts;
  }

  onStatusChange(s: Supply, newStatus: SupplyStatus) {
    if (newStatus === s.status) return;
    if (newStatus === 'Optimized') this.completeSupply(s);
    else if (newStatus === 'Cancelled') this.cancelSupply(s);
  }

  /** POST /api/supplies/{id}/complete — solo válido desde InProgress; deja el suministro facturable.
   *  Sin body — el producto (si aplica) ya quedó guardado desde el alta directa. */
  completeSupply(s: Supply) {
    if (this.completingId()) return;
    this.completingId.set(s.id);
    this.completeError.set('');
    this.svc.complete(s.id).subscribe({
      next: (res) => {
        this.completingId.set(null);
        s.status = res.status;
        s.optimizedAt = res.optimizedAt;
      },
      error: (e) => {
        this.completingId.set(null);
        this.completeError.set(e?.error?.message ?? 'No se pudo optimizar el suministro. Inténtalo de nuevo.');
      },
    });
  }

  /** POST /api/supplies/{id}/cancel — Admin, o el Collaborator dueño; funciona en cualquier estado salvo ya cancelado */
  cancelSupply(s: Supply) {
    this.confirm.confirm({
      message:     `¿Dar de baja el suministro de <strong>${s.holderName}</strong>? Esta acción no se puede deshacer.`,
      header:      'Confirmar baja',
      icon:        'pi pi-exclamation-triangle',
      acceptLabel: 'Dar de baja',
      rejectLabel: 'Cancelar',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => {
        this.cancellingId.set(s.id);
        this.svc.cancel(s.id).subscribe({
          next: (res) => {
            this.cancellingId.set(null);
            s.status = res.status;
            s.cancellationReason = res.cancellationReason;
            s.cancelledAt = res.cancelledAt;
            this.msg.add({ severity: 'success', summary: 'Suministro dado de baja', detail: `${s.holderName} fue dado de baja.` });
          },
          error: (e) => {
            this.cancellingId.set(null);
            this.msg.add({ severity: 'error', summary: 'Error', detail: e?.error?.message ?? 'No se pudo dar de baja el suministro.' });
          },
        });
      },
    });
  }
}
