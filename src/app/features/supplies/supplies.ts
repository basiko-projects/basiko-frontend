import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../core/services/auth.service';
import { ProviderLogoService } from '../../shared/services/provider-logo.service';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { toDateParam } from '../../shared/utils/date-param';
import { downloadXlsx } from '../../shared/utils/xlsx';
import { FormsModule } from '@angular/forms';
import { forkJoin, of } from 'rxjs';
import { finalize, map, switchMap } from 'rxjs/operators';
import { SuppliesService } from '../../core/services/supplies.service';
import { Supply, SupplyStatus, CategoryCode, ExternalSubmissionStatus, GanaExternalContractStatus } from '../../core/models/supply.model';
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
import { ReassignOwnerDialogComponent } from './reassign-owner-dialog/reassign-owner-dialog';
import { BasikoLoader } from '../../shared/components/basiko-loader/basiko-loader';
import { Icon, IconName } from '../../shared/components/icon/icon';

import { PillSelect, PillOption } from '../../shared/components/pill-select/pill-select';

@Component({
  selector: 'app-supplies',
  standalone: true,
  imports: [
    FormsModule,
    SelectModule, DatePickerModule, TooltipModule, ButtonModule, PopoverModule, ConfirmDialogModule, ToastModule,
    DataTableComponent, BasikoLoader, Icon, RouterLink, SupplyDetail, PillSelect, ReassignOwnerDialogComponent,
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
  private auth    = inject(AuthService);
  /** Columnas a elegir y vistas guardadas: solo para el administrador */
  readonly isAdmin = this.auth.isAdmin();

  // ── Columnas disponibles ────────────────────────────────
  readonly columnCatalog: SupplyColumn[] = [
    { key: 'user',          label: 'Cliente',            group: 'Cliente', fixed: true },
    { key: 'dni',           label: 'DNI',                group: 'Cliente' },
    { key: 'email',         label: 'Email',              group: 'Cliente',   value: s => s.holderEmail },
    { key: 'phone',         label: 'Teléfono',           group: 'Cliente',   value: s => s.holderPhone },
    { key: 'iban',          label: 'IBAN',               group: 'Cliente',   value: s => s.holderIban ? '•••• ' + s.holderIban.replace(/\s/g, '').slice(-4) : '' },
    { key: 'status',        label: 'Estado',             group: 'Contrato',  align: 'center' },
    { key: 'type',          label: 'Tipo',               group: 'Contrato',  align: 'center' },
    { key: 'provider',      label: 'Proveedor',          group: 'Contrato',  value: s => this.providerOf(s) },
    { key: 'product',       label: 'Producto',           group: 'Contrato',  value: s => this.productOf(s) },
    { key: 'tariff',        label: 'Tarifa',             group: 'Contrato',  value: s => s.tariffCode || s.serviceName },
    { key: 'cups',          label: 'CUPS',               group: 'Contrato',  value: s => s.cups, mono: true },
    { key: 'savings',       label: 'Ahorro estimado',    group: 'Contrato',  align: 'right', value: s => s.estimatedSavings != null ? this.eur.format(s.estimatedSavings) : '' },
    { key: 'holderChange',  label: 'Cambio de titular',  group: 'Contrato',  align: 'center', value: s => s.isHolderChange ? 'Sí' : 'No' },
    { key: 'activeSupply',  label: 'Suministro previo',  group: 'Contrato',  align: 'center', value: s => s.hasActiveSupply === false ? 'No (alta nueva)' : 'Sí' },
    { key: 'origin',        label: 'Origen del alta',    group: 'Contrato',  value: s => ({ InvoiceOcr: 'Factura (IA)', ManualStaff: 'Manual' } as Record<string, string>)[s.originFlow] ?? s.originFlow },
    { key: 'cancelReason',  label: 'Motivo de baja',     group: 'Contrato',  value: s => s.cancellationReason ?? '' },
    { key: 'address',       label: 'Dirección',          group: 'Dirección', value: s => [s.street, s.floor && s.floor + 'º', s.door].filter(Boolean).join(' ') },
    { key: 'postalCode',    label: 'Código postal',      group: 'Dirección', value: s => s.postalCode },
    { key: 'locality',      label: 'Localidad',          group: 'Dirección', value: s => s.locality },
    { key: 'province',      label: 'Provincia',          group: 'Dirección', value: s => s.province },
    { key: 'commercial',    label: 'Colaborador',        group: 'Colaborador' },
    { key: 'userEmail',     label: 'Email del colaborador', group: 'Colaborador', value: s => s.userEmail },
    { key: 'createdAt',     label: 'Fecha de alta',      group: 'Fechas',    value: s => this.date(s.createdAt) },
    { key: 'optimizedAt',   label: 'Fecha optimizado',   group: 'Fechas',    value: s => this.date(s.optimizedAt) },
    { key: 'cancelledAt',   label: 'Fecha de baja',      group: 'Fechas',    value: s => this.date(s.cancelledAt) },
    { key: 'updatedAt',     label: 'Última actualización', group: 'Fechas',  value: s => this.date(s.updatedAt) },
  ];
  readonly columnGroups = ['Cliente', 'Contrato', 'Dirección', 'Colaborador', 'Fechas'];
  readonly defaultColumns = ['user', 'dni', 'status', 'commercial', 'type'];
  private eur = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  private date(v: string | null | undefined) { return v ? new Date(v).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' }) : ''; }
  // Logo de la compañía (prueba varias direcciones antes de poner las iniciales)
  private logos = inject(ProviderLogoService);
  private logoTry = signal<Record<string, number>>({});
  logoFor(s: Supply): string | null {
    const key = this.providerOf(s); if (!key) return null;
    return this.logos.candidates({ providerId: s.providerId, providerName: key })[this.logoTry()[key] ?? 0] ?? null;
  }
  logoError(s: Supply) { const k = this.providerOf(s); this.logoTry.update(m => ({ ...m, [k]: (m[k] ?? 0) + 1 })); }

  /** Compañía con la que se tramitó; admite varias formas por si el backend la manda anidada */
  providerOf(s: Supply): string {
    const x = s as Supply & { provider?: { name?: string } | string | null; product?: { providerName?: string; provider?: { name?: string } } | null; productProviderName?: string | null };
    return s.providerName ?? (typeof x.provider === 'string' ? x.provider : x.provider?.name) ?? x.product?.providerName ?? x.product?.provider?.name ?? x.productProviderName ?? '';
  }
  productOf(s: Supply): string {
    const x = s as Supply & { product?: { name?: string } | null };
    return s.productName ?? x.product?.name ?? '';
  }
  colDef(key: string): SupplyColumn | undefined { return this.columnCatalog.find(c => c.key === key); }
  cell(s: Supply, key: string): string { return this.colDef(key)?.value?.(s) || '—'; }

  /** Columnas que se ven ahora, en orden (Cliente siempre la primera) */
  columns = signal<string[]>([...this.defaultColumns]);
  shownColumns = computed(() => this.isAdmin ? this.columns() : this.defaultColumns);
  hiddenByGroup = computed(() => this.columnGroups.map(g => ({ group: g, cols: this.columnCatalog.filter(c => c.group === g && !c.fixed && !this.columns().includes(c.key)) })).filter(x => x.cols.length));
  addColumn(key: string) { this.columns.update(c => [...c, key]); }
  removeColumn(key: string) { if (!this.colDef(key)?.fixed) this.columns.update(c => c.filter(k => k !== key)); }
  moveColumn(key: string, dir: -1 | 1) {
    this.columns.update(c => {
      const i = c.indexOf(key), j = i + dir;
      if (i < 1 || j < 1 || j >= c.length) return c;   // la 1.ª (Cliente) no se mueve
      const n = [...c]; [n[i], n[j]] = [n[j], n[i]]; return n;
    });
  }
  resetColumns() { this.columns.set([...(this.activeView()?.columns ?? this.defaultColumns)]); }

  // ── Vistas guardadas (columnas + filtros) ───────────────
  /** Se guardan en este navegador, por usuario: el servidor todavía no tiene dónde guardarlas */
  private viewsKey = `basiko_supply_views_${this.auth.userId() ?? 'admin'}`;
  views = signal<SupplyView[]>(this.readViews());
  activeViewId = signal<string | null>(localStorage.getItem(this.viewsKey + '_active'));
  activeView = computed(() => this.views().find(v => v.id === this.activeViewId()) ?? null);
  /** Se fuerza a recalcular «hay cambios» cuando cambian los filtros (no son signals) */
  private filtersTick = signal(0);
  isDirty = computed(() => {
    this.filtersTick();
    const base = this.activeView() ?? { columns: this.defaultColumns, filters: {} as SupplyViewFilters };
    return JSON.stringify(base.columns) !== JSON.stringify(this.columns()) || JSON.stringify(this.normFilters(base.filters)) !== JSON.stringify(this.currentFilters());
  });
  private readViews(): SupplyView[] { try { return JSON.parse(localStorage.getItem(this.viewsKey) || '[]'); } catch { return []; } }
  private persistViews() { localStorage.setItem(this.viewsKey, JSON.stringify(this.views())); }
  private currentFilters(): SupplyViewFilters {
    return this.normFilters({ status: this.filterStatus, category: this.filterCategory, dateFrom: this.dateFrom ? toDateParam(this.dateFrom) : null, dateTo: this.dateTo ? toDateParam(this.dateTo) : null });
  }
  private normFilters(f: SupplyViewFilters): SupplyViewFilters {
    return { status: f.status ?? null, category: f.category ?? null, dateFrom: f.dateFrom ?? null, dateTo: f.dateTo ?? null };
  }
  applyView(v: SupplyView | null) {
    this.activeViewId.set(v?.id ?? null);
    if (v) localStorage.setItem(this.viewsKey + '_active', v.id); else localStorage.removeItem(this.viewsKey + '_active');
    this.columns.set([...(v?.columns ?? this.defaultColumns)]);
    const f = this.normFilters(v?.filters ?? {});
    this.filterStatus = f.status as SupplyStatus | null;
    this.filterCategory = f.category as CategoryCode | null;
    this.dateFrom = f.dateFrom ? new Date(f.dateFrom + 'T00:00:00') : null;
    this.dateTo = f.dateTo ? new Date(f.dateTo + 'T00:00:00') : null;
    this.search();
  }
  /** Guarda los cambios en la vista abierta */
  saveView() {
    const id = this.activeViewId(); if (!id) return;
    this.views.update(vs => vs.map(v => v.id === id ? { ...v, columns: [...this.columns()], filters: this.currentFilters() } : v));
    this.persistViews(); this.filtersTick.update(n => n + 1);
    this.msg.add({ severity: 'success', summary: 'Vista guardada', detail: this.activeView()?.name });
  }
  // Ventanita para poner nombre (nueva vista o renombrar)
  nameMode = signal<'new' | 'rename'>('new');
  viewName = '';
  openNamePop(ev: Event, pop: Popover, mode: 'new' | 'rename') {
    this.nameMode.set(mode);
    this.viewName = mode === 'rename' ? (this.activeView()?.name ?? '') : '';
    pop.toggle(ev);
  }
  confirmName(pop: Popover) {
    const name = this.viewName.trim(); if (!name) return;
    if (this.nameMode() === 'rename') {
      const id = this.activeViewId();
      this.views.update(vs => vs.map(v => v.id === id ? { ...v, name } : v));
    } else {
      const v: SupplyView = { id: 'v' + Date.now().toString(36), name, columns: [...this.columns()], filters: this.currentFilters() };
      this.views.update(vs => [...vs, v]);
      this.activeViewId.set(v.id); localStorage.setItem(this.viewsKey + '_active', v.id);
      this.msg.add({ severity: 'success', summary: 'Vista creada', detail: name });
    }
    this.persistViews(); pop.hide();
  }
  deleteView() {
    const v = this.activeView(); if (!v) return;
    this.confirm.confirm({
      header: 'Eliminar vista', message: `¿Eliminar la vista «${v.name}»? Los suministros no se ven afectados.`,
      acceptLabel: 'Eliminar', rejectLabel: 'Cancelar', acceptButtonStyleClass: 'p-button-danger',
      accept: () => { this.views.update(vs => vs.filter(x => x.id !== v.id)); this.persistViews(); this.applyView(null); },
    });
  }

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
          { header: 'Proveedor',       value: s => this.providerOf(s),           width: 18 },
          { header: 'Producto',        value: s => this.productOf(s),            width: 22 },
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
  reassigningOwnerOf = signal<Supply | null>(null);

  externalSubmission        = signal<ExternalSubmissionStatus | null>(null);
  loadingExternalSubmission = signal(false);
  retryingExternalSubmission = signal(false);
  forceRetryingExternalSubmission = signal(false);

  /** Estado de contrato en Gana — consulta manual, no se dispara sola al abrir el detalle */
  ganaContractStatus        = signal<GanaExternalContractStatus | null>(null);
  loadingGanaContractStatus = signal(false);
  /** true apenas se recibe una respuesta (200 o 404) — distingue "nunca consultado" de "consultado, sin info" */
  ganaContractStatusChecked = signal(false);

  filterStatus:   SupplyStatus | null = null;
  filterCategory: CategoryCode | null = null;
  dateFrom: Date | null = null;
  dateTo:   Date | null = null;

  get tableColumns(): DataTableColumn[] {
    const cols: DataTableColumn[] = this.shownColumns().map(k => {
      const d = this.colDef(k)!;
      if (k === 'status') return { key: k, label: d.label, align: 'center', filterIcon: true, filterActive: this.filterStatus !== null };
      if (k === 'type')   return { key: k, label: d.label, align: 'center', filterIcon: true, filterActive: this.filterCategory !== null };
      return { key: k, label: d.label, align: d.align };
    });
    return [...cols, { key: 'detail', label: '', align: 'center', width: '60px' }];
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
      // El administrador vuelve a la última vista que tenía abierta, salvo que el enlace traiga sus propios filtros
      const fromLink = q.has('status') || q.has('type');
      if (this.isAdmin && !fromLink && this.activeView()) { this.applyView(this.activeView()); return; }
      if (this.isAdmin && !this.activeView()) this.activeViewId.set(null);
      this.filterStatus   = (q.get('status') as SupplyStatus | null) ?? null;
      this.filterCategory = (q.get('type') as CategoryCode | null) ?? null;
      this.page = 1;
      this.filtersTick.update(n => n + 1);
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

  search() { this.page = 1; this.filtersTick.update(n => n + 1); this.load(); }
  clear()  { this.filterStatus = null; this.filterCategory = null; this.dateFrom = null; this.dateTo = null; this.search(); }

  openDetail(s: Supply) {
    this.viewingItem.set(s);
    this.completeError.set('');
    this.ganaContractStatus.set(null);
    this.ganaContractStatusChecked.set(false);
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

  /** POST /api/supplies/{id}/external-submission/force-retry — solo Admin; reenvía sin importar el estado previo
   *  (ej. "Confirmed" en falso por contratoTest=true). Si el supply estaba Cancelled, el backend lo reactiva —
   *  por eso refrescamos la fila entera, no solo externalSubmission. */
  forceRetryExternalSubmission() {
    const s = this.viewingItem();
    if (!s || this.forceRetryingExternalSubmission()) return;
    this.forceRetryingExternalSubmission.set(true);
    this.svc.forceRetryExternalSubmission(s.id).subscribe({
      next: res => {
        this.externalSubmission.set(res);
        this.forceRetryingExternalSubmission.set(false);
        this.refreshViewingSupply(s.id);
      },
      error: (e) => {
        this.forceRetryingExternalSubmission.set(false);
        this.msg.add({ severity: 'error', summary: 'Error', detail: e?.error?.message ?? 'No se pudo forzar el reenvío.' });
      },
    });
  }

  /** GET /api/supplies/{id}/external-contract-status — manual, un botón explícito en el detalle; nunca polling.
   *  Esta consulta tiene efecto secundario en el backend: si Gana ya activó el contrato, el suministro puede pasar
   *  de InProgress a Optimized del lado del servidor, así que refrescamos la lista para traer el Status real. */
  checkGanaContractStatus() {
    const s = this.viewingItem();
    if (!s || this.loadingGanaContractStatus()) return;
    this.loadingGanaContractStatus.set(true);
    this.svc.getExternalContractStatus(s.id).subscribe({
      next: res => {
        this.ganaContractStatus.set(res);
        this.ganaContractStatusChecked.set(true);
        this.loadingGanaContractStatus.set(false);
        this.refreshViewingSupply(s.id);
      },
      error: (e) => {
        this.loadingGanaContractStatus.set(false);
        this.ganaContractStatusChecked.set(true);
        // 404 = sin información todavía, es el caso normal, no un error de la app
        if (e?.status !== 404) {
          this.msg.add({ severity: 'error', summary: 'Error', detail: e?.error?.message ?? 'No se pudo consultar el estado en Gana.' });
        }
      },
    });
  }

  /** No existe un GET de un solo suministro — se vuelve a pedir la página actual y se sincroniza viewingItem con
   *  el Status fresco, por si la consulta a Gana lo cambió del lado del servidor. */
  private refreshViewingSupply(id: string) {
    this.svc.getAll({
      page: this.page, pageSize: this.pageSize,
      status:      this.filterStatus   ?? undefined,
      serviceType: this.filterCategory ?? undefined,
      dateFrom:    this.dateFrom ? toDateParam(this.dateFrom) : undefined,
      dateTo:      this.dateTo   ? toDateParam(this.dateTo)   : undefined,
    }).subscribe({
      next: r => {
        this.items = r.items ?? [];
        this.total = r.totalCount ?? 0;
        this.totalPages = r.totalPages ?? 1;
        const fresh = this.items.find(i => i.id === id);
        if (fresh) this.viewingItem.set(fresh);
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
  statusSelectOptions(status: SupplyStatus): PillOption<SupplyStatus>[] {
    return this.statusOptsCache[status] ??= this.buildStatusOptions(status);
  }
  /** Una lista por estado, reutilizada en cada detección de cambios (no se crea un array nuevo por fila y ciclo) */
  private statusOptsCache: Partial<Record<SupplyStatus, PillOption<SupplyStatus>[]>> = {};
  private buildStatusOptions(status: SupplyStatus): PillOption<SupplyStatus>[] {
    const opt = (value: SupplyStatus, hint?: string): PillOption<SupplyStatus> => ({ value, label: this.statusLabel(value), color: this.statusDot(value), hint });
    const opts = [opt(status)];
    if (status === 'InProgress') opts.push(opt('Optimized', 'El cambio ya está activo y pasa a ser facturable'));
    if (status !== 'Cancelled') opts.push(opt('Cancelled', 'Dar de baja el suministro'));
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

  /** Solo Admin: abre el diálogo para corregir a qué Collaborator/Agency pertenece el suministro */
  openReassignOwner(s: Supply) { this.reassigningOwnerOf.set(s); }

  onOwnerReassigned() {
    const s = this.reassigningOwnerOf();
    this.reassigningOwnerOf.set(null);
    this.msg.add({ severity: 'success', summary: 'Suministro reasignado', detail: s ? `${s.holderName} fue reasignado.` : undefined });
    this.load();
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

export interface SupplyColumn {
  key: string;
  label: string;
  group: string;
  align?: 'left' | 'center' | 'right';
  /** Cliente no se puede quitar ni mover */
  fixed?: boolean;
  mono?: boolean;
  /** Texto de la celda para las columnas simples (las de Cliente, DNI, Estado, Colaborador y Tipo tienen su propio diseño) */
  value?: (s: Supply) => string;
}
export interface SupplyViewFilters { status?: string | null; category?: string | null; dateFrom?: string | null; dateTo?: string | null; }
export interface SupplyView { id: string; name: string; columns: string[]; filters: SupplyViewFilters; }
