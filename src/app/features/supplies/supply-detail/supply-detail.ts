import { Component, EventEmitter, HostListener, Input, Output, signal } from '@angular/core';
import { DatePipe, CurrencyPipe, NgTemplateOutlet } from '@angular/common';
import { Supply, ExternalSubmissionStatus, GanaExternalContractStatus } from '../../../core/models/supply.model';
import { Icon, IconName } from '../../../shared/components/icon/icon';
import { BasikoLoader } from '../../../shared/components/basiko-loader/basiko-loader';

export interface DetailField { label: string; value: string; mono?: boolean; copy?: boolean; wide?: boolean; }

const STEPS = [
  { key: 'PendingIdentityVerification', label: 'Verificación' },
  { key: 'Pending',                     label: 'Pendiente' },
  { key: 'InProgress',                  label: 'En proceso' },
  { key: 'Optimized',                   label: 'Optimizado' },
] as const;

@Component({
  selector: 'app-supply-detail',
  standalone: true,
  imports: [DatePipe, CurrencyPipe, NgTemplateOutlet, Icon, BasikoLoader],
  templateUrl: './supply-detail.html',
})
export class SupplyDetail {
  @Input({ required: true }) s!: Supply;
  @Input() external: ExternalSubmissionStatus | null = null;
  @Input() loadingExternal = false;
  @Input() retrying = false;
  @Input() isAdmin = false;
  @Input() forceRetrying = false;
  @Input() completing = false;
  @Input() cancelling = false;
  @Input() error = '';
  /** Estado de contrato en Gana: consulta manual (GET /api/supplies/{id}/external-contract-status) */
  @Input() ganaStatus: GanaExternalContractStatus | null = null;
  @Input() loadingGana = false;
  /** true tras una respuesta (200 o 404): distingue "nunca consultado" de "consultado, sin información" */
  @Input() ganaChecked = false;

  @Output() close    = new EventEmitter<void>();
  @Output() complete = new EventEmitter<void>();
  @Output() cancel   = new EventEmitter<void>();
  @Output() retry    = new EventEmitter<void>();
  @Output() forceRetry = new EventEmitter<void>();
  @Output() checkGana = new EventEmitter<void>();

  /** Pestaña activa del detalle */
  tab = signal<'holder' | 'point' | 'record'>('holder');
  /** Campo recién copiado, para mostrar el aviso */
  copied = signal<string | null>(null);

  @HostListener('document:keydown.escape') onEsc() { this.close.emit(); }

  // ── Datos agrupados ────────────────────────────────────
  get holderFields(): DetailField[] {
    const s = this.s;
    return [
      { label: 'Nombre',       value: s.holderName || '—' },
      { label: 'DNI / NIF',    value: s.holderDni || '—', mono: true, copy: !!s.holderDni },
      { label: 'Email',        value: s.holderEmail || '—', copy: !!s.holderEmail, wide: true },
      { label: 'Teléfono',     value: s.holderPhone || '—', copy: !!s.holderPhone },
      { label: 'IBAN',         value: this.iban(s.holderIban), mono: true, copy: !!s.holderIban, wide: true },
      { label: 'Tipo de alta', value: this.altaLabel },
      { label: '¿El cliente es el titular?', value: s.isUserTheHolder ? 'Sí' : 'No' },
    ];
  }
  get pointFields(): DetailField[] {
    const s = this.s;
    return [
      { label: 'CUPS',      value: s.cups || '—', mono: true, copy: !!s.cups, wide: true },
      { label: 'Calle',     value: s.street || '—', wide: true },
      { label: 'Piso',      value: s.floor || '—' },
      { label: 'Puerta',    value: s.door || '—' },
      { label: 'CP',        value: s.postalCode || '—' },
      { label: 'Localidad', value: s.locality || '—' },
      { label: 'Provincia', value: s.province || '—' },
    ];
  }

  get altaLabel(): string {
    if (this.s.hasActiveSupply === false) return 'Alta nueva';
    return this.s.isHolderChange ? 'Cambio de titularidad' : 'Cambio de comercializadora';
  }
  get addressLine1(): string { return [this.s.street, [this.s.floor, this.s.door].filter(Boolean).join(' ')].filter(Boolean).join(', '); }
  get addressLine2(): string { return [this.s.postalCode, this.s.locality, this.s.province && this.s.province !== this.s.locality ? `(${this.s.province})` : ''].filter(Boolean).join(' '); }

  // ── Estado ─────────────────────────────────────────────
  readonly steps = STEPS;
  get stepIndex(): number { return STEPS.findIndex(x => x.key === this.s.status); }
  get cancelled(): boolean { return this.s.status === 'Cancelled'; }
  stepState(i: number): 'done' | 'current' | 'todo' {
    const cur = this.stepIndex;
    if (this.cancelled || cur < 0) return 'todo';
    if (this.s.status === 'Optimized') return 'done';
    return i < cur ? 'done' : i === cur ? 'current' : 'todo';
  }

  statusHint(s: string): string {
    const m: Record<string, string> = {
      PendingIdentityVerification: 'Falta que el titular verifique su identidad. Todavía no se puede optimizar.',
      Pending: 'Esperando a que se tramite con la comercializadora.',
      InProgress: 'La comercializadora está tramitando el cambio. Márcalo como optimizado cuando esté activo.',
      Optimized: 'El cambio está activo y el suministro ya es facturable.',
      Cancelled: 'Este suministro se dio de baja.',
    };
    return m[s] ?? '';
  }

  typeLabel(t: string): string { return ({ LUZ: 'Luz', GAS: 'Gas', MOVIL: 'Móvil', INTERNET: 'Internet' } as Record<string, string>)[t] ?? t; }
  typeIcon(t: string): IconName { return ({ LUZ: 'sun', GAS: 'fire', MOVIL: 'device-phone-mobile', INTERNET: 'wifi' } as Record<string, IconName>)[t] ?? 'bolt'; }

  originLabel(o: string): string {
    const m: Record<string, string> = { ManualStaff: 'Alta manual', Comparator: 'Comparador', Ocr: 'Factura escaneada', Direct: 'Alta directa' };
    return m[o] ?? (o || '—');
  }

  // ── Utilidades ─────────────────────────────────────────
  initials(name: string): string {
    return (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  }
  /** IBAN agrupado de 4 en 4 para que se lea mejor */
  iban(v: string): string { return v ? v.replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim() : '—'; }

  copy(f: DetailField) {
    const raw = f.label === 'IBAN' ? this.s.holderIban : f.value;
    navigator.clipboard?.writeText(raw).then(() => {
      this.copied.set(f.label);
      setTimeout(() => { if (this.copied() === f.label) this.copied.set(null); }, 1400);
    }).catch(() => {});
  }
}
