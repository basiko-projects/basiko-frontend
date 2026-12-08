import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs/operators';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';
import { ToastModule } from 'primeng/toast';
import { MessageService } from 'primeng/api';
import { AuthService } from '../../core/services/auth.service';
import { UsersService } from '../../core/services/users.service';
import { ServiceCommissionRatesService } from '../../core/services/service-commission-rates.service';
import { UserItem } from '../../core/models/user.model';
import { CommissionServiceType } from '../../core/models/commission-rate.model';
import { DataTableComponent, DataTableColumn } from '../../shared/components/data-table/data-table';
import { CommissionRatesDialogComponent } from '../../shared/components/commission-rates-dialog/commission-rates-dialog';
import { BasikoLoader } from '../../shared/components/basiko-loader/basiko-loader';
import { Icon } from '../../shared/components/icon/icon';

@Component({
  selector: 'app-agencies',
  standalone: true,
  imports: [
    DatePipe, FormsModule,
    DialogModule, ButtonModule, InputTextModule, SelectModule, TagModule, TooltipModule, ToastModule,
    DataTableComponent, CommissionRatesDialogComponent, BasikoLoader, Icon,
  ],
  providers: [MessageService],
  templateUrl: './agencies.html',
})
export class AgenciesComponent implements OnInit {
  private auth = inject(AuthService);
  private svc  = inject(UsersService);
  private rates = inject(ServiceCommissionRatesService);
  private msg  = inject(MessageService);

  items:     UserItem[] = [];
  total      = 0;
  loading    = signal(true);
  loadError  = '';
  page       = 1;
  pageSize   = 10;

  /** Mi propia comisión por servicio — tope informativo al configurar la de una Agency (el backend es quien
   *  realmente lo hace cumplir) */
  myMaxAmounts: Partial<Record<CommissionServiceType, number>> = {};

  formVisible = false;
  creating    = signal(false);
  createError = '';
  newFullName = '';
  newEmail    = '';
  newPhoneCountry = '+34';
  newPhoneNumber  = '';
  submitted   = false;

  countryOptions = [
    { label: 'ES +34',  value: '+34'  },
    { label: 'PT +351', value: '+351' },
    { label: 'FR +33',  value: '+33'  },
  ];

  commissionTarget = signal<UserItem | null>(null);

  get tableColumns(): DataTableColumn[] {
    return [
      { key: 'user',    label: 'Agencia' },
      { key: 'phone',   label: 'Teléfono' },
      { key: 'status',  label: 'Estado',   align: 'center' },
      { key: 'created', label: 'Alta' },
      { key: 'actions', label: '',         align: 'center', width: '70px' },
    ];
  }

  ngOnInit() {
    this.loadMyCommissionRates();
    this.load();
  }

  /** GET /api/users?role=Agency — confirmado contra el backend: un Collaborator ya recibe solo a sí mismo y a
   *  sus propias Agencies (scoping server-side vía GetOwnedUserIdsUseCase), sin query param extra que mandar. */
  load() {
    this.loading.set(true);
    this.loadError = '';
    this.svc.getAll({ role: 'Agency', page: this.page, pageSize: this.pageSize })
      .pipe(finalize(() => this.loading.set(false))).subscribe({
        next: r => { this.items = r.items ?? []; this.total = r.totalCount ?? 0; },
        error: e => {
          this.loadError = e?.status === 401
            ? 'Sin autorización. Verifica tu sesión.'
            : 'Error al cargar tus Agencies. Inténtalo de nuevo.';
        },
      });
  }

  private loadMyCommissionRates() {
    const myId = this.auth.getUserId();
    if (!myId) return;
    this.rates.getRates(myId).subscribe({
      next: list => {
        this.myMaxAmounts = {};
        for (const r of list) this.myMaxAmounts[r.serviceType] = r.amount;
      },
    });
  }

  onPageChange(p: number)        { this.page = p; this.load(); }
  onPageSizeChange(size: number) { this.pageSize = size; this.page = 1; this.load(); }

  openCreate() {
    this.formVisible = true;
    this.submitted   = false;
    this.createError = '';
    this.newFullName = '';
    this.newEmail    = '';
    this.newPhoneCountry = '+34';
    this.newPhoneNumber  = '';
  }
  closeCreate() { this.formVisible = false; }

  onPhoneNumberInput(value: string) {
    const maxDigits = this.newPhoneCountry === '+34' ? 9 : 15;
    this.newPhoneNumber = value.replace(/\D/g, '').slice(0, maxDigits);
  }

  /** POST /api/users con solo fullName/email/phone — el backend ignora cualquier role/parentCollaboratorId y
   *  siempre crea una Agency bajo este Collaborator. Sin password: la Agency la elige ella misma por correo. */
  submitCreate() {
    this.submitted = true;
    if (!this.newFullName || !this.newEmail) return;

    this.creating.set(true);
    this.createError = '';
    const phone = this.newPhoneNumber ? `${this.newPhoneCountry}${this.newPhoneNumber}` : '';

    this.svc.createAgency({ fullName: this.newFullName, email: this.newEmail, phone }).subscribe({
      next: () => {
        this.creating.set(false);
        this.formVisible = false;
        this.msg.add({ severity: 'success', summary: 'Agencia creada', detail: `${this.newFullName} fue dada de alta correctamente.` });
        this.load();
      },
      error: e => {
        this.creating.set(false);
        this.createError = e?.error?.message ?? 'No se pudo crear la agencia.';
      },
    });
  }

  openCommissionRates(u: UserItem) { this.commissionTarget.set(u); }
  closeCommissionRates()           { this.commissionTarget.set(null); }
}
