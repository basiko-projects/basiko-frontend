import { Component, Input, Output, EventEmitter, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { forkJoin } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { UsersService } from '../../../core/services/users.service';
import { SuppliesService } from '../../../core/services/supplies.service';
import { Supply } from '../../../core/models/supply.model';
import { BasikoLoader } from '../../../shared/components/basiko-loader/basiko-loader';
import { Icon } from '../../../shared/components/icon/icon';

interface OwnerOption { label: string; value: string; }

/** Solo Admin: corrige a qué Collaborator/Agency pertenece un suministro (ej. el admin lo dio de
 *  alta a su propio nombre y hay que reasignarlo). No toca comisión ni ningún otro dato del supply. */
@Component({
  selector: 'app-reassign-owner-dialog',
  standalone: true,
  imports: [FormsModule, DialogModule, ButtonModule, SelectModule, BasikoLoader, Icon],
  templateUrl: './reassign-owner-dialog.html',
})
export class ReassignOwnerDialogComponent implements OnInit {
  @Input({ required: true }) supply!: Supply;
  @Output() saved     = new EventEmitter<void>();
  @Output() cancelled = new EventEmitter<void>();

  private usersSvc = inject(UsersService);
  private svc      = inject(SuppliesService);

  loadingOptions = signal(true);
  options        = signal<OwnerOption[]>([]);
  saving         = signal(false);
  apiError       = '';
  sub            = false;
  selectedUserId = '';

  ngOnInit() {
    this.selectedUserId = this.supply.userId ?? '';
    forkJoin([
      this.usersSvc.getAll({ role: 'Collaborator', pageSize: 200 }),
      this.usersSvc.getAll({ role: 'Agency', pageSize: 200 }),
    ]).pipe(finalize(() => this.loadingOptions.set(false))).subscribe({
      next: ([collaborators, agencies]) => {
        const toOption = (roleLabel: string) => (u: { id: string; fullName: string; email: string }): OwnerOption =>
          ({ value: u.id, label: `${u.fullName} (${roleLabel}) · ${u.email}` });
        this.options.set([
          ...(collaborators.items ?? []).map(toOption('Colaborador')),
          ...(agencies.items ?? []).map(toOption('Agencia')),
        ]);
      },
      error: () => { this.apiError = 'No se pudo cargar la lista de colaboradores/agencias.'; },
    });
  }

  submit() {
    this.sub = true;
    if (!this.selectedUserId) return;
    this.apiError = '';
    this.saving.set(true);
    this.svc.reassignOwner(this.supply.id, this.selectedUserId).subscribe({
      next: () => { this.saving.set(false); this.saved.emit(); },
      error: (e) => {
        this.saving.set(false);
        this.apiError = e?.error?.message ?? 'No se pudo reasignar el suministro.';
      },
    });
  }
}
