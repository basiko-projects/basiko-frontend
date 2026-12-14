import { Component, Input, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgTemplateOutlet } from '@angular/common';
import { forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { DashboardTimeseriesPoint, StatsGroupBy } from '../../../core/models/stats.model';
import { SuppliesService } from '../../../core/services/supplies.service';
import { ComparisonHistoryService } from '../../../core/services/comparison-history.service';
import { AuthService } from '../../../core/services/auth.service';
import { Icon } from '../../../shared/components/icon/icon';

interface Activity { kind: 'supply' | 'comparison'; who: string; text: string; date: string; }

const BLUE = '#0074FF';
const GREEN = '#16A34A';
const MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const MONTHS_FULL = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const pad2 = (n: number) => String(n).padStart(2, '0');

/** Curva monótona (Fritsch–Carlson): suave pero sin pasarse por debajo de 0 ni inventar picos. */
export function monotonePath(pts: [number, number][]): string {
  const n = pts.length;
  if (!n) return '';
  if (n === 1) return `M${pts[0][0]},${pts[0][1]}`;
  const dx: number[] = [], m: number[] = [], t: number[] = [];
  for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0]; m[i] = (pts[i + 1][1] - pts[i][1]) / dx[i]; }
  t[0] = m[0]; t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i] / m[i], b = t[i + 1] / m[i], h = a * a + b * b;
    if (h > 9) { const k = 3 / Math.sqrt(h); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
  }
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += ` C${pts[i][0] + h},${pts[i][1] + t[i] * h} ${pts[i + 1][0] - h},${pts[i + 1][1] - t[i + 1] * h} ${pts[i + 1][0]},${pts[i + 1][1]}`;
  }
  return d;
}

function niceMax(v: number): number {
  if (v <= 4) return 4;
  if (v <= 8) return 8;
  if (v <= 12) return 12;
  if (v <= 16) return 16;
  return Math.ceil(v / 10) * 10;
}

interface Series { key: string; name: string; color: string; values: number[]; dashed?: boolean; }

@Component({
  selector: 'app-evolution-block',
  standalone: true,
  imports: [RouterLink, NgTemplateOutlet, Icon],
  templateUrl: './evolution-block.html',
})
export class EvolutionBlock implements OnInit {
  private supplies = inject(SuppliesService);
  private history  = inject(ComparisonHistoryService);
  /** Las comparaciones solo las ve el administrador; el resto de roles solo ve los suministros creados */
  readonly isAdmin = inject(AuthService).isAdmin();

  @Input() points: DashboardTimeseriesPoint[] = [];
  @Input() prev: DashboardTimeseriesPoint[] = [];
  @Input() groupBy: StatsGroupBy = 'day';
  @Input() rangeLabel = '';
  @Input() loading = false;

  readonly BLUE = BLUE;
  readonly GREEN = GREEN;

  hover = signal<{ chart: string; i: number } | null>(null);


  activity = signal<Activity[] | null>(null);

  ngOnInit() {
    forkJoin({
      s: this.supplies.getAll({ page: 1, pageSize: 6 } as any).pipe(map(r => r.items ?? []), catchError(() => of([]))),
      c: !this.isAdmin ? of([]) : this.history.getAll({ page: 1, pageSize: 6 }).pipe(map(r => r.items ?? []), catchError(() => of([]))),
    }).subscribe(({ s, c }) => {
      const eur = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
      const items: Activity[] = [
        ...s.map(x => ({ kind: 'supply' as const, who: x.holderName || x.userFullName, text: `${x.serviceName || x.serviceType} · ${[x.street, x.locality].filter(Boolean).join(', ')}`, date: x.createdAt })),
        ...c.map(x => ({ kind: 'comparison' as const, who: x.userFullName, text: x.annualSavings > 0 ? `Ahorro estimado ${eur.format(x.annualSavings)} al año` : (x.productName || 'Comparación de tarifa'), date: x.createdAt })),
      ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
      this.activity.set(items);
    });
  }

  // ── Datos ──────────────────────────────────────────────
  get n() { return this.points.length; }
  get sVals() { return this.points.map(p => p.supplies); }
  get cVals() { return this.points.map(p => p.comparisons); }
  sum(v: number[]) { return v.reduce((a, b) => a + b, 0); }
  get totalS() { return this.sum(this.sVals); }
  get totalC() { return this.sum(this.cVals); }

  delta(cur: number, key: 'supplies' | 'comparisons'): number | null {
    if (!this.prev.length) return null;
    const p = this.sum(this.prev.map(x => x[key]));
    if (!p) return null;
    return Math.round(((cur - p) / p) * 100);
  }
  get dS() { return this.delta(this.totalS, 'supplies'); }
  get dC() { return this.delta(this.totalC, 'comparisons'); }

  label(i: number): string {
    const p = this.points[i]; if (!p) return '';
    const d = new Date(p.date + 'T00:00:00');
    return this.groupBy === 'month' ? MONTHS[d.getMonth()] : `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`;
  }
  longLabel(i: number): string {
    const p = this.points[i]; if (!p) return '';
    const d = new Date(p.date + 'T00:00:00');
    if (this.groupBy === 'month') return `${MONTHS_FULL[d.getMonth()]} ${d.getFullYear()}`;
    if (this.groupBy === 'week') return `semana del ${d.getDate()} ${MONTHS[d.getMonth()].toLowerCase()}`;
    return `${d.getDate()} ${MONTHS[d.getMonth()].toLowerCase()}`;
  }
  cap(s: string) { return s ? s[0].toUpperCase() + s.slice(1) : s; }

  // ── Geometría de gráficos de línea ─────────────────────
  line(chart: string, series: Series[], W: number, H: number) {
    const pl = 30, pr = 12, pt = 12, pb = 28;
    const iw = W - pl - pr, ih = H - pt - pb, n = this.n;
    const max = niceMax(Math.max(1, ...series.flatMap(s => s.values)));
    const x = (i: number) => n > 1 ? pl + (i * iw) / (n - 1) : pl + iw / 2;
    const y = (v: number) => pt + ih - (v / max) * ih;
    const step = n > 8 ? Math.ceil(n / 7) : 1;
    return {
      chart, W, H, pl, pr, pt, ih, bottom: pt + ih,
      grid: [0, 1, 2, 3, 4].map(k => ({ y: y((max * k) / 4), v: Math.round((max * k) / 4) })),
      xLabels: this.points.map((_, i) => ({ x: x(i), t: this.label(i), i })).filter(l => l.i % step === 0 || l.i === n - 1),
      series: series.map(s => {
        const pts = s.values.map((v, i) => [x(i), y(v)] as [number, number]);
        const d = monotonePath(pts);
        return { ...s, d, area: s.dashed || !pts.length ? '' : `${d} L${x(n - 1)},${pt + ih} L${x(0)},${pt + ih} Z`, ys: s.values.map(y) };
      }),
      xs: this.points.map((_, i) => x(i)),
    };
  }

  get chartA() {
    return this.line('a', [
      { key: 'supplies', name: 'Suministros', color: BLUE, values: this.sVals },
      ...(this.isAdmin ? [{ key: 'comparisons', name: 'Comparaciones', color: GREEN, values: this.cVals }] : []),
    ], 640, 240);
  }

  // ── Tooltip ────────────────────────────────────────────
  onMove(ev: MouseEvent, chart: string, W: number, xs: number[]) {
    const svg = ev.currentTarget as SVGElement;
    const r = svg.getBoundingClientRect();
    const px = ((ev.clientX - r.left) * W) / r.width;
    let best = 0, bd = Infinity;
    xs.forEach((x, i) => { const d = Math.abs(x - px); if (d < bd) { bd = d; best = i; } });
    const h = this.hover();
    if (!h || h.chart !== chart || h.i !== best) this.hover.set({ chart, i: best });
  }
  hoverIn(chart: string): number | null { const h = this.hover(); return h && h.chart === chart ? h.i : null; }

  // ── Utilidades de presentación ─────────────────────────
  initials(name: string): string {
    return (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  }
  ago(iso: string): string {
    const d = new Date(iso), diff = (Date.now() - d.getTime()) / 1000;
    if (diff < 60) return 'ahora';
    if (diff < 3600) return `hace ${Math.floor(diff / 60)} min`;
    if (diff < 86400) return `hace ${Math.floor(diff / 3600)} h`;
    if (diff < 172800) return 'ayer';
    if (diff < 604800) return `hace ${Math.floor(diff / 86400)} días`;
    return `${d.getDate()} ${MONTHS[d.getMonth()].toLowerCase()}`;
  }
}
