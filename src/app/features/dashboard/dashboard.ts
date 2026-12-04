import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CurrencyPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs/operators';
import { SkeletonModule } from 'primeng/skeleton';
import { DatePickerModule } from 'primeng/datepicker';
import { PopoverModule } from 'primeng/popover';
import { SelectModule } from 'primeng/select';
import { AuthService } from '../../core/services/auth.service';
import { StatsService } from '../../core/services/stats.service';
import { UsersService } from '../../core/services/users.service';
import { DashboardKpi, DashboardTimeseriesPoint, StatsGroupBy } from '../../core/models/stats.model';
import { Icon, IconName } from '../../shared/components/icon/icon';

interface CollaboratorOption { id: string | null; label: string; }

interface KpiDisplay { hasData: boolean; pct: number; arrowUp: boolean; good: boolean; }

interface QuickAction {
  title:    string;
  subtitle: string;
  icon:     IconName;
  route:    string;
}

type Period = 'today' | 'week' | 'month' | 'quarter' | 'year' | 'custom';

function toDateParam(d: Date): string { return d.toISOString().split('T')[0]; }
function pad2(n: number): string { return String(n).padStart(2, '0'); }

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink, CurrencyPipe, SkeletonModule, FormsModule, DatePickerModule, PopoverModule, SelectModule, Icon],
  templateUrl: './dashboard.html',
})
export class DashboardComponent implements OnInit {
  private auth  = inject(AuthService);
  private stats = inject(StatsService);
  private users = inject(UsersService);

  userName = computed(() => this.auth.currentUser()?.name || 'Administrador');
  isAdmin  = this.auth.isAdmin();

  /** Solo se pueblan y se muestran para un Admin — un Collaborator siempre ve lo suyo */
  collaboratorOptions: CollaboratorOption[] = [{ id: null, label: 'Todos los colaboradores' }];
  selectedCollaboratorId: string | null = null;

  loading      = signal(true);
  activePeriod = signal<Period>('month');
  loadError    = '';

  totalSupplies         = 0;
  pendingOrderValue     = 0;
  pendingOrderDiffAbs   = 0;
  availableToInvoice    = 0;

  private readonly emptyTrend: KpiDisplay = { hasData: false, pct: 0, arrowUp: true, good: true };
  suppliesTrend: KpiDisplay = this.emptyTrend;
  pendingOrderTrend: KpiDisplay = this.emptyTrend;

  customFrom: Date | null = null;
  customTo:   Date | null = null;

  showSupplies    = true;
  showComparisons = true;

  timeseries: DashboardTimeseriesPoint[] = [];
  groupBy: StatsGroupBy = 'day';

  periods = [
    { key: 'today'   as Period, label: 'Hoy' },
    { key: 'week'    as Period, label: 'Semana' },
    { key: 'month'   as Period, label: 'Mes' },
    { key: 'quarter' as Period, label: 'Trimestre' },
    { key: 'year'    as Period, label: 'Año' },
    { key: 'custom'  as Period, label: 'Personalizado' },
  ];

  private readonly allQuickActions: QuickAction[] = [
    { title: 'Nueva oferta',   subtitle: 'Crear tarifa de luz, gas o internet', icon: 'bolt',           route: '/services' },
    { title: 'Usuarios',       subtitle: 'Gestionar usuarios de la plataforma', icon: 'users',          route: '/users' },
    { title: 'Comparaciones',  subtitle: 'Ver actividad reciente de usuarios',  icon: 'chart-bar',      route: '/comparison-history' },
    { title: 'Suministros',    subtitle: 'Gestionar contratos activos',        icon: 'document-check', route: '/supplies' },
  ];

  /** Admin ve las 4; el resto de roles solo "Nueva oferta" y "Suministros". */
  get quickActions(): QuickAction[] {
    if (this.auth.isAdmin()) return this.allQuickActions;
    return this.allQuickActions.filter(a => a.title === 'Nueva oferta' || a.title === 'Suministros');
  }

  get chartRangeLabel(): string {
    const [start, end] = this.currentRange();
    const fmt = (d: Date) => `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`;
    return `${fmt(start)} – ${fmt(end)}`;
  }

  get chart() {
    const pts = this.timeseries;
    const n = pts.length;
    const plotLeft = 44, plotRight = 530, plotTop = 8, plotBottom = 158;
    const step = n > 1 ? (plotRight - plotLeft) / (n - 1) : 0;
    const xs = pts.map((_, i) => plotLeft + i * step);

    const activeValues: number[] = [];
    if (this.showSupplies)    pts.forEach(p => activeValues.push(p.supplies));
    if (this.showComparisons) pts.forEach(p => activeValues.push(p.comparisons));
    const rawMax  = activeValues.length ? Math.max(...activeValues) : 0;
    const niceMax = Math.max(5, Math.ceil(rawMax / 5) * 5);

    const yFor = (v: number) => plotBottom - (v / niceMax) * (plotBottom - plotTop);

    const linePath = (values: number[]) =>
      values.length ? values.map((v, i) => `${i === 0 ? 'M' : 'L'} ${xs[i]},${yFor(v)}`).join(' ') : '';

    const areaPath = (values: number[]) => {
      if (!values.length) return '';
      return `${linePath(values)} L ${xs[xs.length - 1]},${plotBottom} L ${xs[0]},${plotBottom} Z`;
    };

    const suppliesValues    = pts.map(p => p.supplies);
    const comparisonsValues = pts.map(p => p.comparisons);

    const gridYs = [8, 38, 68, 98, 128, 158];
    const gridLabels = gridYs.map((y, i) => ({ y, value: Math.round(niceMax * (5 - i) / 5) }));

    const labelStep = n > 8 ? Math.ceil(n / 6) : 1;
    const xLabels = pts
      .map((p, i) => ({ x: xs[i], label: this.formatBucketLabel(p.date) }))
      .filter((_, i) => i % labelStep === 0 || i === n - 1);

    return {
      n,
      suppliesPath:    this.showSupplies    ? linePath(suppliesValues)    : '',
      suppliesArea:    this.showSupplies    ? areaPath(suppliesValues)    : '',
      comparisonsPath: this.showComparisons ? linePath(comparisonsValues) : '',
      comparisonsArea: this.showComparisons ? areaPath(comparisonsValues) : '',
      gridLabels,
      xLabels,
    };
  }

  ngOnInit() {
    this.load();
    if (this.isAdmin) this.loadCollaborators();
  }

  private loadCollaborators() {
    this.users.getAll({ role: 'Collaborator', isActive: true, pageSize: 100 }).subscribe({
      next: res => {
        this.collaboratorOptions = [
          { id: null, label: 'Todos los colaboradores' },
          ...res.items.map(u => ({ id: u.id, label: u.fullName })),
        ];
      },
    });
  }

  onCollaboratorChange() { this.load(); }

  onPeriodChange(p: Period) {
    this.activePeriod.set(p);
    if (p !== 'custom') this.load();
  }

  applyCustomRange() {
    this.activePeriod.set('custom');
    this.load();
  }

  /** [start, end] del período activo, ambos como Date a medianoche */
  private currentRange(): [Date, Date] {
    const now = new Date();
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let start: Date;
    switch (this.activePeriod()) {
      case 'today':    start = new Date(end); break;
      case 'week': {
        const dow = now.getDay();
        start = new Date(end);
        start.setDate(end.getDate() - (dow === 0 ? 6 : dow - 1));
        break;
      }
      case 'month':    start = new Date(now.getFullYear(), now.getMonth(), 1); break;
      case 'quarter':  start = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1); break;
      case 'year':     start = new Date(now.getFullYear(), 0, 1); break;
      case 'custom':   start = this.customFrom ?? new Date(now.getFullYear(), now.getMonth(), 1);
                        return [start, this.customTo ?? end];
    }
    return [start, end];
  }

  /**
   * El backend ya resuelve el período anterior y el % de variación (previousValue/changePercent).
   * changePercent viene AUSENTE (no null) cuando previousValue es 0 — en ese caso no hay base
   * de comparación real, así que no mostramos ni 0% ni infinito.
   */
  private kpiDisplay(kpi: DashboardKpi, badWhenUp = false): KpiDisplay {
    const hasData = kpi.changePercent !== undefined && kpi.changePercent !== null;
    if (!hasData) return { hasData: false, pct: 0, arrowUp: true, good: true };
    const arrowUp = kpi.changePercent! >= 0;
    const good    = badWhenUp ? kpi.changePercent! <= 0 : kpi.changePercent! >= 0;
    return { hasData: true, pct: Math.round(Math.abs(kpi.changePercent!)), arrowUp, good };
  }

  private groupByForSpan(days: number): StatsGroupBy {
    if (days <= 31)  return 'day';
    if (days <= 180) return 'week';
    return 'month';
  }

  private formatBucketLabel(dateStr: string): string {
    const d = new Date(dateStr + 'T00:00:00');
    if (this.groupBy === 'month') {
      const months = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
      return months[d.getMonth()];
    }
    return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`;
  }

  load() {
    this.loading.set(true);
    this.loadError = '';

    const [start, end] = this.currentRange();
    const spanDays = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
    this.groupBy = this.groupByForSpan(spanDays);

    this.stats.getDashboard({
      from: toDateParam(start),
      to:   toDateParam(end),
      groupBy: this.groupBy,
      collaboratorId: this.selectedCollaboratorId ?? undefined,
    })
      .pipe(finalize(() => this.loading.set(false))).subscribe({
        next: ({ summary, timeseries, availableToInvoiceThisMonth }) => {
          this.timeseries    = timeseries ?? [];
          this.totalSupplies = summary.managedSupplies.value;
          this.pendingOrderValue = summary.pendingOrderValue.value;
          this.pendingOrderDiffAbs = Math.abs(summary.pendingOrderValue.value - summary.pendingOrderValue.previousValue);
          this.availableToInvoice = availableToInvoiceThisMonth ?? 0;

          this.suppliesTrend = this.kpiDisplay(summary.managedSupplies);
          this.pendingOrderTrend = this.kpiDisplay(summary.pendingOrderValue);
        },
        error: e => {
          this.loadError = e?.status === 403
            ? 'No tienes permisos para ver las estadísticas.'
            : 'Error al cargar las estadísticas. Inténtalo de nuevo.';
        },
      });
  }

  periodBtnClasses(active: boolean): string {
    const base = 'h-8 px-3.5 rounded-[9px] text-[0.82rem] font-medium border-none cursor-pointer whitespace-nowrap transition-[background-color,color,box-shadow] duration-300 ease-(--ease-out)';
    return active
      ? `${base} bg-white text-sx-text shadow-[0_1px_2px_rgba(10,20,40,0.08),0_0_0_1px_rgba(10,20,40,0.04)]`
      : `${base} bg-transparent text-sx-text-2 hover:text-sx-text`;
  }

  pillClasses(good: boolean): string {
    const base = 'inline-flex items-center gap-[3px] rounded-full text-[0.72rem] font-medium py-[0.2rem] px-2.25 whitespace-nowrap';
    return good ? `${base} bg-sx-primary-bg text-sx-primary-text` : `${base} bg-sx-red-bg text-sx-red`;
  }

  legendItemClasses(dim: boolean): string {
    const base = 'inline-flex items-center gap-1.5 bg-transparent border-none cursor-pointer text-[0.78rem] font-medium text-sx-text-2 p-0 transition-opacity';
    return dim ? `${base} opacity-40` : base;
  }
}
