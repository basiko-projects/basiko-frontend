import { Component, EventEmitter, HostListener, Input, Output, inject, signal } from '@angular/core';
import { IsActiveMatchOptions, RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { FiscalProfileDialogService } from '../../shared/services/fiscal-profile-dialog.service';
import { HelpDialogService } from '../../shared/services/help-dialog.service';
import { Icon } from '../../shared/components/icon/icon';
import { NAV_ADMIN, NAV_COLLABORATOR, NAV_MAIN } from '../nav-data';

const MIN_W = 200, MAX_W = 320, MINI_AT = 140;

/**
 * Menú lateral de escritorio. Se estrecha arrastrando su borde y, casi a cero, se queda solo con
 * iconos; también se pliega con el botón que aparece en el borde o con doble clic en él.
 * Tono claro (por defecto) u oscuro, a elegir desde el menú de usuario.
 */
@Component({
  selector: 'app-side-nav',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, Icon],
  templateUrl: './side-nav.html',
  host: { class: 'relative' },
})
export class SideNav {
  @Input() tone: 'dark' | 'light' = 'light';
  /** Modo menú deslizante (móvil/tablet): siempre desplegado, ancho fijo y sin tirador ni botón de plegar */
  @Input() drawer = false;
  @Output() toneChange = new EventEmitter<'dark' | 'light'>();

  auth          = inject(AuthService);
  profileDialog = inject(FiscalProfileDialogService);
  help          = inject(HelpDialogService);
  /** Ruta exacta, pero sin tener en cuenta los filtros (?status=…) */
  exactPath: IsActiveMatchOptions = { paths: 'exact', queryParams: 'ignored', fragment: 'ignored', matrixParams: 'ignored' };
  main  = NAV_MAIN;
  admin = NAV_ADMIN;
  collaborator = NAV_COLLABORATOR;

  mini     = signal(localStorage.getItem('basiko_nav_mini') === '1');
  width    = signal(Number(localStorage.getItem('basiko_nav_w')) || 248);
  dragging = signal(false);
  menuOpen = signal(false);

  get dark() { return this.tone === 'dark'; }
  get isMini() { return !this.drawer && this.mini(); }
  /** En modo drawer ocupa todo su contenedor (w-64 va en rem y el html es de 15px: un ancho fijo en px se saldría
   *  y asomaría por el borde al cerrar el menú) */
  get navWidth(): string { return this.drawer ? '100%' : `${this.isMini ? 68 : this.width()}px`; }

  get asideClass(): string {
    return 'side-nav h-full flex flex-col ' + (this.isMini ? 'is-mini ' : '') +
      (this.dark ? 'is-dark bg-[#0A0A0A] ' : 'bg-[#F1F3F5] ') +
      (this.dragging() ? '' : 'transition-[width,background-color] duration-500 ease-(--ease-out)');
  }

  setMini(v: boolean) {
    this.mini.set(v);
    localStorage.setItem('basiko_nav_mini', v ? '1' : '0');
    this.menuOpen.set(false);
  }
  toggleMini() { this.setMini(!this.mini()); }

  startDrag(e: PointerEvent) {
    e.preventDefault();
    const startX = e.clientX;
    const startW = this.mini() ? 68 : this.width();
    this.dragging.set(true);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    const move = (ev: PointerEvent) => {
      const w = startW + ev.clientX - startX;
      if (w < MINI_AT) { this.mini.set(true); return; }
      this.mini.set(false);
      this.width.set(Math.round(Math.min(MAX_W, Math.max(MIN_W, w))));
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      this.dragging.set(false);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      localStorage.setItem('basiko_nav_w', String(this.width()));
      this.setMini(this.mini());
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  /** Flechas del teclado sobre el tirador */
  onHandleKey(e: KeyboardEvent) {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (this.width() - 20 < MIN_W) this.setMini(true); else this.width.update(w => w - 20);
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (this.mini()) this.setMini(false); else this.width.update(w => Math.min(MAX_W, w + 20));
    }
    localStorage.setItem('basiko_nav_w', String(this.width()));
  }

  toggleMenu(e: Event) { e.stopPropagation(); this.menuOpen.update(v => !v); }

  @HostListener('document:click')
  onDocumentClick() { this.menuOpen.set(false); }

  getInitial(): string {
    const u = this.auth.currentUser();
    return (u?.name || u?.email || 'A').charAt(0).toUpperCase();
  }
}
