import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { toDateParam } from '../../shared/utils/date-param';
import { RouterLink } from '@angular/router';
import { CurrencyPipe, DatePipe, NgTemplateOutlet } from '@angular/common';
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
import { EvolutionBlock } from './evolution-block/evolution-block';

interface CollaboratorOption { id: string | null; label: string; }

interface KpiDisplay { hasData: boolean; pct: number; arrowUp: boolean; good: boolean; }

type Period = 'today' | 'week' | 'month' | 'quarter' | 'year' | 'custom';

function pad2(n: number): string { return String(n).padStart(2, '0'); }

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink, CurrencyPipe, DatePipe, NgTemplateOutlet, SkeletonModule, FormsModule, DatePickerModule, PopoverModule, SelectModule, Icon, EvolutionBlock],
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
  /** Selección en curso del calendario de rango: no se aplica hasta pulsar «Aplicar» */
  draftRange: (Date | null)[] | null = null;
  readonly today = new Date();

  timeseries: DashboardTimeseriesPoint[] = [];
  prevTimeseries: DashboardTimeseriesPoint[] = [];

  groupBy: StatsGroupBy = 'day';

  periods = [
    { key: 'today'   as Period, label: 'Hoy' },
    { key: 'week'    as Period, label: 'Semana' },
    { key: 'month'   as Period, label: 'Mes' },
    { key: 'quarter' as Period, label: 'Trimestre' },
    { key: 'year'    as Period, label: 'Año' },
    { key: 'custom'  as Period, label: 'Personalizado' },
  ];

  get chartRangeLabel(): string {
    const [start, end] = this.currentRange();
    const fmt = (d: Date) => `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`;
    return `${fmt(start)} – ${fmt(end)}`;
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

  openCustomRange() {
    this.draftRange = this.customFrom ? [this.customFrom, this.customTo] : null;
  }

  applyCustomRange() {
    const [from, to] = this.draftRange ?? [];
    if (!from || !to) return;
    this.customFrom = from;
    this.customTo   = to;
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

    // Periodo anterior de la misma duración, para comparar
    const prevEnd = new Date(start); prevEnd.setDate(prevEnd.getDate() - 1);
    const prevStart = new Date(prevEnd); prevStart.setDate(prevStart.getDate() - (spanDays - 1));
    this.prevTimeseries = [];
    this.stats.getDashboard({
      from: toDateParam(prevStart), to: toDateParam(prevEnd), groupBy: this.groupBy,
      collaboratorId: this.selectedCollaboratorId ?? undefined,
    }).subscribe({ next: r => this.prevTimeseries = r.timeseries ?? [], error: () => {} });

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

}
