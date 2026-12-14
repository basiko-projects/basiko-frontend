import { Component, EventEmitter, Input, OnInit, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { ServiceCommissionRatesService } from '../../../core/services/service-commission-rates.service';
import { CommissionServiceType } from '../../../core/models/commission-rate.model';
import { BasikoLoader } from '../basiko-loader/basiko-loader';
import { Icon, IconName } from '../icon/icon';

interface RateRow {
  serviceType: CommissionServiceType;
  label:       string;
  amount:      number;
  saving:      boolean;
  saved:       boolean;
  error:       string;
}

@Component({
  selector: 'app-commission-rates-dialog',
  standalone: true,
  imports: [FormsModule, DialogModule, InputTextModule, BasikoLoader, Icon],
  templateUrl: './commission-rates-dialog.html',
})
export class CommissionRatesDialogComponent implements OnInit {
  @Input() userId!: string;
  @Input() userName = '';
  /** Solo cuando un Collaborator configura a una de sus Agencies — tope informativo (lo que él mismo tiene
   *  configurado para ese serviceType); quien realmente lo hace cumplir es el backend, esto es solo UI */
  @Input() maxAmounts: Partial<Record<CommissionServiceType, number>> | null = null;
  @Output() closed = new EventEmitter<void>();

  private svc = inject(ServiceCommissionRatesService);

  loading   = signal(true);
  loadError = '';

  rows: RateRow[] = [
    { serviceType: 'LUZ',      label: 'Luz',      amount: 0, saving: false, saved: false, error: '' },
    { serviceType: 'GAS',      label: 'Gas',      amount: 0, saving: false, saved: false, error: '' },
    { serviceType: 'MOBILE',   label: 'Móvil',    amount: 0, saving: false, saved: false, error: '' },
    { serviceType: 'INTERNET', label: 'Internet', amount: 0, saving: false, saved: false, error: '' },
  ];

  ngOnInit() {
    this.svc.getRates(this.userId).subscribe({
      next: rates => {
        for (const r of rates) {
          const row = this.rows.find(x => x.serviceType === r.serviceType);
          if (row) row.amount = r.amount;
        }
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError = 'No se pudo cargar la comisión por servicio.';
      },
    });
  }

  iconFor(t: CommissionServiceType): IconName {
    return ({ LUZ: 'sun', GAS: 'fire', MOBILE: 'device-phone-mobile', INTERNET: 'wifi' } as Record<CommissionServiceType, IconName>)[t];
  }

  maxFor(serviceType: CommissionServiceType): number | null {
    return this.maxAmounts?.[serviceType] ?? null;
  }

  save(row: RateRow) {
    if (row.saving) return;
    row.saving = true;
    row.error  = '';
    row.saved  = false;
    this.svc.setRate(this.userId, { serviceType: row.serviceType, amount: row.amount }).subscribe({
      next: res => {
        row.saving = false;
        row.amount = res.amount;
        row.saved  = true;
        setTimeout(() => row.saved = false, 1500);
      },
      error: e => {
        row.saving = false;
        row.error  = e?.error?.message ?? 'No se pudo guardar.';
      },
    });
  }
}
