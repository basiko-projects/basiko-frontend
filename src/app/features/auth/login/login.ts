import { Component, OnDestroy, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { BasikoLoader } from '../../../shared/components/basiko-loader/basiko-loader';
import { Icon, IconName } from '../../../shared/components/icon/icon';

interface Feature {
  icon:  IconName;
  title: string;
  text:  string;
  stat:  string;
}

const REVIEW_INTERVAL_MS = 5000;

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule, BasikoLoader, Icon],
  templateUrl: './login.html',
  styleUrl: './login.css',
})
export class LoginComponent implements OnDestroy {
  private auth   = inject(AuthService);
  private router = inject(Router);

  email    = '';
  password = '';
  loading  = signal(false);
  error    = signal('');
  submitted = false;
  showPwd = signal(false);
  readonly currentYear = new Date().getFullYear();

  /** Lo que se puede hacer en el portal — rota en el panel de presentación (antes eran reseñas de ejemplo) */
  reviews: Feature[] = [
    { icon: 'sparkles',  title: 'Alta con IA en minutos',      text: 'Sube la factura y Basiko rellena casi todos los datos del contrato por ti.', stat: 'Lectura automática de factura' },
    { icon: 'arrow-path', title: 'Compara tarifas al momento', text: 'Encuentra la mejor oferta de luz y gas para cada cliente con un clic.',     stat: 'Ofertas ordenadas por ahorro' },
    { icon: 'banknotes', title: 'Facturación sin papeleo',     text: 'Comisiones y facturas de colaboradores calculadas automáticamente.',      stat: 'Todo en un mismo panel' },
  ];
  currentReview = signal(0);
  private reviewTimer = setInterval(() => this.nextReview(), REVIEW_INTERVAL_MS);

  nextReview() {
    this.currentReview.update(i => (i + 1) % this.reviews.length);
  }

  selectReview(i: number) {
    this.currentReview.set(i);
    clearInterval(this.reviewTimer);
    this.reviewTimer = setInterval(() => this.nextReview(), REVIEW_INTERVAL_MS);
  }

  ngOnDestroy() {
    clearInterval(this.reviewTimer);
  }

  inputClasses(invalid: boolean): string {
    const base = 'login-input w-full h-12 px-4 bg-white border rounded-xl text-[15px] text-sx-text outline-none transition-[border-color,box-shadow] duration-400 ease-(--ease-out) placeholder:text-sx-text-3';
    return invalid
      ? `${base} border-sx-red focus:shadow-[0_0_0_4px_var(--sx-red-bg)]`
      : `${base} border-sx-border-2 hover:border-[rgba(10,20,40,0.24)] focus:border-sx-primary-line focus:shadow-[0_0_0_4px_var(--sx-primary-bg)]`;
  }

  login() {
    this.submitted = true;
    if (!this.email || !this.password) return;
    this.loading.set(true);
    this.error.set('');
    this.auth.login(this.email, this.password).subscribe({
      next:  () => this.router.navigate(['/dashboard']),
      error: (e) => {
        this.error.set(e?.error?.error ?? e?.error?.message ?? 'Credenciales incorrectas.');
        this.loading.set(false);
      },
    });
  }
}
