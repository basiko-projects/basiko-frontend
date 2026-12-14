import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs/operators';
import { ServicesService } from '../../../core/services/services.service';
import { ProvidersService } from '../../../core/services/providers.service';
import { ServiceGroup, ServiceTariff, ServiceTariffProduct, GanaSyncResult, GasProductType, UpdateTariffGasDetailDto } from '../../../core/models/service.model';
import { TarifaFormComponent } from '../modals/tarifa-form/tarifa-form';
import { ProductoLuzFormComponent } from '../modals/producto-luz-form/producto-luz-form';
import { BoeLuzFormComponent } from '../modals/boe-luz-form/boe-luz-form';
import { OmieLuzFormComponent } from '../modals/omie-luz-form/omie-luz-form';
import { NuevoServicioFormComponent } from '../modals/nuevo-servicio-form/nuevo-servicio-form';
import { BasikoLoader } from '../../../shared/components/basiko-loader/basiko-loader';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { SelectModule } from 'primeng/select';
import { InputTextModule } from 'primeng/inputtext';
import { DataTableComponent, DataTableColumn } from '../../../shared/components/data-table/data-table';
import { Icon } from '../../../shared/components/icon/icon';

@Component({
  selector: 'app-services-shell',
  standalone: true,
  imports: [
    TarifaFormComponent, ProductoLuzFormComponent, BoeLuzFormComponent, OmieLuzFormComponent, NuevoServicioFormComponent,
    BasikoLoader, ButtonModule, DataTableComponent, Icon, FormsModule, DialogModule, InputTextModule, SelectModule,
  ],
  templateUrl: './services-shell.html',
  host: { class: 'block' },
})
export class ServicesShellComponent implements OnInit {
  private svc         = inject(ServicesService);
  private providersSvc = inject(ProvidersService);

  /** Ids de proveedores con integración externa activa (ej. Gana) — para el aviso "Falta tarifa de Gana" */
  integratedProviderIds = signal<Set<string>>(new Set());

  serviceGroups    = signal<ServiceGroup[]>([]);
  activeGroupId    = signal<string | null>(null);
  activeTarifa     = signal<ServiceTariff | null>(null);
  activeContentTab = signal<string>('productos');
  loadingTarifas   = signal(false);

  productColumns: DataTableColumn[] = [
    { key: 'name',       label: 'Nombre' },
    { key: 'type',       label: 'Tipo',       align: 'center' },
    { key: 'commission', label: 'Comisión',   align: 'center' },
    { key: 'provider',   label: 'Proveedor',  align: 'center' },
    { key: 'status',     label: 'Estado',     align: 'center' },
    { key: 'actions',    label: 'Acciones',   align: 'center', width: '110px' },
  ];

  showNewTarifaForm     = false;
  showNewServiceForm    = false;
  showProductoLuz       = false;
  showBoe               = false;
  showOmie              = false;
  editingBoeData: { periods: { period: string; priceKwDay: number }[]; validFrom: string; validUntil?: string | null } | null = null;
  editingOmieData: any = null;

  viewingProduct   = signal<any>(null);
  loadingDetailFor = signal<number | null>(null);
  editingProduct   = signal<any>(null);
  deleteConfirmId       = signal<number | null>(null);
  deleting              = signal(false);

  syncingGana    = signal(false);
  ganaSyncResult = signal<GanaSyncResult | null>(null);
  ganaSyncError  = signal('');

  private detailCache = new Map<string, any>();

  get activeGroup(): () => ServiceGroup | null {
    return () => this.serviceGroups().find(g => g.id === this.activeGroupId()) ?? null;
  }

  sortedTarifas(): ServiceTariff[] {
    return [...(this.activeGroup()?.tariffs ?? [])].sort((a, b) =>
      (a.code ?? a.name).localeCompare(b.code ?? b.name, 'es', { numeric: true })
    );
  }

  contentTabs() {
    const type = this.activeGroup()?.serviceType ?? '';
    if (type === 'LUZ')      return [{ key:'productos', label:'Productos' }, { key:'boe', label:'Potencia BOE' }, { key:'omie', label:'Reparto OMIE' }];
    if (type === 'GAS')      return [{ key:'gas', label:'Tarifa' }];
    return [{ key:'config', label:'Configuración' }];
  }

  /** Gas no tiene productos: la tarifa (RL.1/RL.2/RL.3) es lo que se contrata. Precio y comisión viven en su
   *  gas-detail. Puede venir de cualquier proveedor; si este tiene integración (ej. Gana), el sync pone los precios. */
  get isGas(): boolean { return this.activeGroup()?.serviceType === 'GAS'; }

  /** Gas se muestra como una tabla con todas sus tarifas (RL.1/RL.2/RL.3), sin navegar tarifa por tarifa */
  gasColumns: DataTableColumn[] = [
    { key: 'tariff',     label: 'Tarifa' },
    { key: 'type',       label: 'Tipo',              align: 'center' },
    { key: 'energy',     label: 'Energía (€/kWh)',   align: 'center' },
    { key: 'fixed',      label: 'Término fijo (€/mes)', align: 'center' },
    { key: 'commission', label: 'Comisión fija',     align: 'center' },
    { key: 'provider',   label: 'Proveedor',         align: 'center' },
    { key: 'actions',    label: 'Acciones',          align: 'center', width: '90px' },
  ];

  /** Diálogo de gas (PUT gas-detail, upsert). Una tarifa sincronizada (con externalTariffId) solo deja editar
   *  nombre y comisión; una sin sincronizar, o sin gas-detail todavía (alta), permite cargar precios y proveedor. */
  editingGas = signal<{ tariffId: number; code: string; isNew: boolean; synced: boolean } | null>(null);
  loadingGasFor  = signal<number | null>(null);
  gasForm = this.emptyGasForm();
  gasSubmitted = false;
  savingGas   = signal(false);
  gasError    = signal('');
  providerOpts = signal<{ label: string; value: string }[]>([]);
  readonly gasTypeOpts: { label: string; value: GasProductType }[] = [
    { label: 'Fijo', value: 'FIXED' },
    { label: 'Indexado PVP', value: 'INDEXED_PVP' },
    { label: 'Indexado TTF', value: 'INDEXED_TTF' },
  ];

  private emptyGasForm() {
    return {
      name: '', fixedCommissionAmount: null as number | null,
      productType: 'FIXED' as GasProductType, marginKwh: null as number | null, fixedTermDay: null as number | null,
      indexMargin: null as number | null, providerId: null as string | null,
    };
  }

  openGasEdit(t: ServiceTariff) {
    if (this.loadingGasFor() !== null) return;
    this.gasError.set('');
    this.gasSubmitted = false;
    const code = t.code ?? t.name;
    // Sin gas-detail todavía: alta directa del precio, sin GET
    if (!t.gas) {
      this.gasForm = { ...this.emptyGasForm(), name: t.name };
      this.editingGas.set({ tariffId: t.id, code, isNew: true, synced: false });
      return;
    }
    this.loadingGasFor.set(t.id);
    this.svc.getGasDetail(t.id).pipe(finalize(() => this.loadingGasFor.set(null))).subscribe({
      next: d => {
        this.gasForm = {
          name: d.name ?? '', fixedCommissionAmount: d.fixedCommissionAmount,
          productType: (d.productType as GasProductType) ?? 'FIXED', marginKwh: d.marginKwh, fixedTermDay: d.fixedTermDay,
          indexMargin: d.indexMargin, providerId: d.providerId ?? null,
        };
        this.editingGas.set({ tariffId: t.id, code, isNew: false, synced: !!d.externalTariffId });
      },
      error: (e: any) => this.gasError.set(e?.error?.message ?? 'No se pudo cargar la tarifa de gas.'),
    });
  }

  /** Errores del formulario de gas — mismos requisitos que valida el backend */
  gasInvalid(field: 'name' | 'productType' | 'marginKwh' | 'fixedTermDay' | 'indexMargin'): boolean {
    const f = this.gasForm, e = this.editingGas();
    if (field === 'name') return !f.name.trim();
    if (!e || e.synced) return false;
    if (field === 'indexMargin') return f.productType !== 'FIXED' && f.indexMargin == null;
    return f[field] == null;
  }

  private gasFormValid(): boolean {
    return !(['name', 'productType', 'marginKwh', 'fixedTermDay', 'indexMargin'] as const).some(k => this.gasInvalid(k));
  }

  closeGasEdit() { this.editingGas.set(null); this.gasError.set(''); }

  saveGas() {
    const e = this.editingGas();
    if (!e || this.savingGas()) return;
    this.gasSubmitted = true;
    if (!this.gasFormValid()) return;
    const f = this.gasForm;
    const dto: UpdateTariffGasDetailDto = { name: f.name.trim(), fixedCommissionAmount: f.fixedCommissionAmount ?? null };
    // En tarifas sincronizadas el backend ignora los precios; ni se envían
    if (!e.synced) Object.assign(dto, {
      productType: f.productType, marginKwh: f.marginKwh, fixedTermDay: f.fixedTermDay,
      indexMargin: f.productType === 'FIXED' ? null : f.indexMargin, providerId: f.providerId,
    });
    this.savingGas.set(true);
    this.gasError.set('');
    this.svc.updateGasDetail(e.tariffId, dto)
      .pipe(finalize(() => this.savingGas.set(false)))
      .subscribe({
        next: () => { this.closeGasEdit(); this.loadServices(); },
        error: (err: any) => this.gasError.set(err?.error?.message ?? 'No se pudieron guardar los cambios.'),
      });
  }


  typeLabel(t: string): string {
    // Gas usa además INDEXED_PVP / INDEXED_TTF (enum GasProductType del backend)
    return ({ FIXED: 'Fijo', INDEXED: 'Indexado', INDEXED_PVP: 'Indexado PVP', INDEXED_TTF: 'Indexado TTF' } as Record<string, string>)[t] ?? t;
  }

  typeColor(t: string): string {
    return ({ LUZ:'#D97706', GAS:'#059669', MOBILE:'#7C3AED', INTERNET:'#0284C7' } as any)[t] ?? '#227CFF';
  }
  typeBg(t: string): string {
    return ({ LUZ:'rgba(217,119,6,0.12)', GAS:'rgba(5,150,105,0.12)', MOBILE:'rgba(124,58,237,0.12)', INTERNET:'rgba(2,132,199,0.12)' } as any)[t] ?? 'rgba(0,116,255,0.12)';
  }

  ngOnInit() {
    this.loadServices();
    this.providersSvc.getAll().subscribe({
      next: providers => {
        this.integratedProviderIds.set(new Set(providers.filter(p => p.externalIntegrationCode).map(p => p.id)));
        this.providerOpts.set(providers.map(p => ({ label: p.name, value: p.id })));
      },
    });
  }

  /** Igual que en productos de luz: solo avisa si el proveedor tiene integración activa y falta su id de tarifa */
  gasMissingExternalTariff(g: { providerId?: string | null; externalTariffId?: string | null }): boolean {
    return !!g.providerId && this.integratedProviderIds().has(g.providerId) && !g.externalTariffId;
  }

  missingExternalTariff(p: ServiceTariffProduct): boolean {
    return !!p.providerId && this.integratedProviderIds().has(p.providerId) && !p.externalTariffId;
  }

  /** POST /api/admin/gana-tariffs/sync — siempre 200; warnings[] no vacío significa que algo no se sincronizó bien */
  syncGana() {
    if (this.syncingGana()) return;
    this.syncingGana.set(true);
    this.ganaSyncResult.set(null);
    this.ganaSyncError.set('');
    this.svc.syncGanaTariffs().subscribe({
      next: res => {
        this.syncingGana.set(false);
        this.ganaSyncResult.set(res);
        this.loadServices();
      },
      error: (e: any) => {
        this.syncingGana.set(false);
        this.ganaSyncError.set(e?.error?.message ?? 'No se pudo sincronizar con Gana. Inténtalo de nuevo.');
      },
    });
  }

  closeGanaSyncResult() {
    this.ganaSyncResult.set(null);
    this.ganaSyncError.set('');
  }

  loadServices() {
    const prevTarifaId = this.activeTarifa()?.id;
    this.loadingTarifas.set(true);
    this.svc.getServices().pipe(finalize(() => this.loadingTarifas.set(false))).subscribe({
      next: groups => {
        this.serviceGroups.set(groups);
        if (prevTarifaId) {
          const fresh = groups.flatMap(g => g.tariffs).find(t => t.id === prevTarifaId);
          if (fresh) this.activeTarifa.set(fresh);
        } else if (groups.length && !this.activeGroupId()) {
          this.selectGroup(groups[0]);
        }
      },
    });
  }

  selectGroup(group: ServiceGroup) {
    this.activeGroupId.set(group.id);
    this.activeTarifa.set(null);
    this.activeContentTab.set(this.contentTabs()[0]?.key ?? 'productos');
    if (group.tariffs.length) this.selectTarifa(group.tariffs[0]);
  }

  selectTarifa(tarifa: ServiceTariff) {
    this.activeTarifa.set(tarifa);
    this.activeContentTab.set(this.contentTabs()[0]?.key ?? 'productos');
    this.viewingProduct.set(null);
  }

  private fetchProductDetail(tariffId: number, productId: number, cb: (d: any) => void, onError?: () => void) {
    const cacheKey = `${tariffId}-${productId}`;
    if (this.detailCache.has(cacheKey)) { cb(this.detailCache.get(cacheKey)); return; }
    this.svc.getProductById(tariffId, productId).subscribe({
      next: d => { this.detailCache.set(cacheKey, d); cb(d); },
      error: () => { onError?.(); },
    });
  }

  openProductView(productId: number) {
    const tariffId = this.activeTarifa()!.id;
    this.loadingDetailFor.set(productId);
    this.fetchProductDetail(
      tariffId, productId,
      d => { this.viewingProduct.set(d); this.loadingDetailFor.set(null); },
      () => this.loadingDetailFor.set(null),
    );
  }

  startEditProduct(productId: number) {
    const tariffId = this.activeTarifa()!.id;
    this.fetchProductDetail(tariffId, productId, d => {
      this.editingProduct.set(d);
    });
  }

  closeProductoForm() {
    this.showProductoLuz = false;
    this.editingProduct.set(null);
  }

  onProductSaved() {
    const tariffId  = this.activeTarifa()?.id;
    const productId = this.editingProduct()?.id;
    this.closeProductoForm();
    if (tariffId && productId) this.detailCache.delete(`${tariffId}-${productId}`);
    this.loadServices();
  }

  doDeleteProduct() {
    const productId = this.deleteConfirmId();
    const tariffId  = this.activeTarifa()?.id;
    if (productId === null || !tariffId) return;
    this.deleting.set(true);
    this.svc.deleteProduct(tariffId, productId).subscribe({
      next: () => {
        this.deleting.set(false);
        this.deleteConfirmId.set(null);
        this.detailCache.delete(`${tariffId}-${productId}`);
        this.loadServices();
      },
      error: () => { this.deleting.set(false); },
    });
  }

  onTarifaSaved() {
    this.showNewTarifaForm = false;
    this.loadServices();
  }

  onServiceSaved() {
    this.showNewServiceForm = false;
    this.loadServices();
  }

  buildEditBoe() {
    const boe = this.activeTarifa()!.boePeriods!;
    return {
      periods:    boe.map(b => ({ period: b.period, priceKwDay: b.priceKwDay })),
      validFrom:  boe[0]?.validFrom ?? '',
      validUntil: boe[0]?.validUntil ?? null,
    };
  }

  onModalSaved() {
    this.detailCache.clear();
    this.loadServices();
  }

  typeTabClasses(active: boolean): string {
    const base = 'inline-flex items-center gap-[7px] h-9 px-4 border-none text-[13px] font-medium cursor-pointer rounded-full transition-[background-color,color,box-shadow] duration-300';
    return active
      ? `${base} bg-white text-sx-text shadow-[0_6px_16px_-8px_rgba(10,20,40,0.25),0_0_0_1px_rgba(10,20,40,0.06)]`
      : `${base} bg-transparent text-sx-text-2 hover:text-sx-text`;
  }

  tarifaTabClasses(active: boolean): string {
    const base = 'py-1.5 px-3.5 rounded-full border text-xs font-semibold font-mono cursor-pointer transition-all duration-300 active:scale-[0.97]';
    return active
      ? `${base} bg-sx-primary-btn border-sx-primary-btn text-white`
      : `${base} border-sx-border bg-transparent text-sx-text-2 hover:border-sx-border-2 hover:text-sx-primary`;
  }

  contentTabClasses(active: boolean): string {
    const base = 'py-[7px] px-3.5 pb-2 border-none bg-transparent text-[13px] font-medium cursor-pointer border-b-2 -mb-px transition-all rounded-t-lg';
    return active
      ? `${base} text-sx-primary font-semibold border-b-sx-primary`
      : `${base} text-sx-text-2 border-b-transparent hover:text-sx-text hover:bg-sx-surface-2`;
  }

  productTypeBadgeClasses(type: string): string {
    const base = 'inline-block py-0.5 px-2 rounded-full text-[11px] font-semibold';
    return type === 'INDEXED'
      ? `${base} bg-sx-primary-bg text-sx-primary-text`
      : `${base} bg-sx-surface-2 text-sx-text-2`;
  }

  statusChipClasses(isOn: boolean): string {
    const base = 'inline-block py-0.5 px-2 rounded-full text-[11px] font-semibold border';
    return isOn
      ? `${base} bg-sx-green-bg text-sx-green border-sx-border-2`
      : `${base} bg-sx-surface-2 text-sx-text-3 border-sx-border`;
  }

  pgValClasses(isBoe: boolean): string {
    const base = 'text-xs font-semibold tabular-nums rounded-lg py-1.25 px-2 w-full text-center';
    return isBoe
      ? `${base} text-sx-primary-text bg-sx-primary-bg border border-sx-border-2`
      : `${base} text-sx-text bg-sx-surface border border-sx-border`;
  }

  commissionLabel(amount: number | null | undefined): string {
    return amount !== null && amount !== undefined ? `Comisión: ${amount} €` : 'Comisión: —';
  }

  commissionBadgeClasses(amount: number | null | undefined): string {
    const base = 'inline-block py-0.5 px-2 rounded-full text-[10px] font-semibold tracking-wide';
    return amount !== null && amount !== undefined
      ? `${base} bg-sx-green-bg text-sx-green`
      : `${base} bg-sx-surface-2 text-sx-text-3`;
  }
}
