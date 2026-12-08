import { Component, Input, Output, EventEmitter, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { UsersService } from '../../../core/services/users.service';
import { UserItem } from '../../../core/models/user.model';
import { finalize } from 'rxjs/operators';
import { generatePassword } from '../../../core/helpers/password.helpers';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { PasswordModule } from 'primeng/password';
import { SelectModule } from 'primeng/select';
import { MessageModule } from 'primeng/message';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { BasikoLoader } from '../../../shared/components/basiko-loader/basiko-loader';
import { Icon } from '../../../shared/components/icon/icon';

@Component({
  selector: 'app-user-form',
  standalone: true,
  imports: [
    FormsModule,
    DialogModule, ButtonModule, InputTextModule,
    PasswordModule, SelectModule, MessageModule, ToggleSwitchModule, BasikoLoader, Icon,
  ],
  templateUrl: './user-form.html',
})
export class UserFormComponent implements OnInit {
  @Input() editUser: UserItem | null = null;
  @Output() saved     = new EventEmitter<void>();
  @Output() cancelled = new EventEmitter<void>();

  private svc = inject(UsersService);

  saving    = signal(false);
  submitted = false;
  apiError  = '';

  resetting     = signal(false);
  /** Mensaje tal cual lo manda el backend — ya trae el email interpolado, ej. "Email de recuperación de
   *  contraseña enviado a erwin@example.com." — nunca se reemplaza por un texto genérico propio */
  resetMessage  = signal<string | null>(null);
  resetError    = '';

  fullName     = '';
  email        = '';
  phoneCountry = '+34';
  phoneNumber  = '';
  password     = '';
  role: 'Admin' | 'Collaborator' | 'Agency' = 'Collaborator';
  isActive = true;

  /** Solo tiene sentido al crear una Agency — opcional, le asigna un Collaborator de entrada. Si se deja vacío,
   *  la Agency queda "directa" (trabaja con la comisión por defecto del producto). */
  parentCollaboratorId: string | null = null;
  collaboratorOpts: { label: string; value: string }[] = [];
  loadingCollaborators = signal(false);

  roleOpts = [
    { label: 'Administrador', value: 'Admin' },
    { label: 'Colaborador',   value: 'Collaborator' },
    { label: 'Agencia',       value: 'Agency' },
  ];

  countryOptions = [
    { label: 'ES +34',  value: '+34'  },
    { label: 'PT +351', value: '+351' },
    { label: 'FR +33',  value: '+33'  },
  ];

  ngOnInit() {
    if (this.editUser) {
      this.fullName = this.editUser.fullName;
      this.email    = this.editUser.email;
      this.role     = this.editUser.role === 'Admin' || this.editUser.role === 'Agency' ? this.editUser.role : 'Collaborator';
      this.isActive = this.editUser.isActive;

      const rawPhone = this.editUser.phone ?? '';
      const matchedCountry = this.countryOptions.find(c => rawPhone.startsWith(c.value));
      this.phoneCountry = matchedCountry?.value ?? '+34';
      this.phoneNumber  = (matchedCountry ? rawPhone.slice(matchedCountry.value.length) : rawPhone).replace(/\D/g, '');
    }
  }

  /** El selector de Collaborator solo aplica al crear una Agency — se carga la primera vez que hace falta */
  onRoleChange() {
    if (!this.editUser && this.role === 'Agency' && this.collaboratorOpts.length === 0 && !this.loadingCollaborators()) {
      this.loadingCollaborators.set(true);
      this.svc.getAll({ role: 'Collaborator', pageSize: 200 }).pipe(finalize(() => this.loadingCollaborators.set(false))).subscribe({
        next: r => { this.collaboratorOpts = (r.items ?? []).map(c => ({ label: c.fullName, value: c.id })); },
      });
    }
  }

  onPhoneNumberInput(value: string) {
    const maxDigits = this.phoneCountry === '+34' ? 9 : 15;
    this.phoneNumber = value.replace(/\D/g, '').slice(0, maxDigits);
  }

  generatePassword() {
    this.password = generatePassword();
  }

  copied = signal(false);

  copyPassword() {
    if (!this.password) return;
    navigator.clipboard.writeText(this.password).then(() => {
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1500);
    });
  }

  /** POST /api/users/{id}/reset-password — el backend NO genera ni manda una contraseña: envía por email un
   *  link de "elegir nueva contraseña" (válido 48h, un solo uso) con el flujo /set-password. No se manda
   *  ninguna contraseña elegida acá, ni se envía desde submit()/update(). */
  resetPassword() {
    if (!this.editUser || this.resetting()) return;
    this.resetting.set(true);
    this.resetError = '';
    this.svc.resetPassword(this.editUser.id).subscribe({
      next: res => { this.resetting.set(false); this.resetMessage.set(res.message); },
      error: e => {
        this.resetting.set(false);
        this.resetError = e?.error?.message ?? 'No se pudo resetear la contraseña.';
      },
    });
  }

  submit() {
    this.submitted = true;
    this.apiError  = '';

    if (!this.fullName || !this.email || !this.role) return;
    if (!this.editUser && !this.password) return;

    this.saving.set(true);
    const phone = this.phoneNumber ? `${this.phoneCountry}${this.phoneNumber}` : '';

    const obs = this.editUser
      ? this.svc.update(this.editUser.id, {
          fullName: this.fullName,
          email:    this.email,
          phone,
          role:     this.role,
          isActive: this.isActive,
        })
      : this.svc.create({
          fullName: this.fullName,
          email:    this.email,
          phone,
          password: this.password,
          role:     this.role,
          ...(this.role === 'Agency' && this.parentCollaboratorId ? { parentCollaboratorId: this.parentCollaboratorId } : {}),
        });

    obs.subscribe({
      next:  () => { this.saving.set(false); this.saved.emit(); },
      error: e  => {
        this.saving.set(false);
        this.apiError = e?.error?.message ?? 'Error al guardar el usuario.';
      },
    });
  }
}
