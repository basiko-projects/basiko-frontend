import { Component, inject, Output, EventEmitter, signal, HostListener } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { FiscalProfileDialogService } from '../../shared/services/fiscal-profile-dialog.service';
import { Icon, IconName } from '../../shared/components/icon/icon';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [RouterLink, Icon],
  templateUrl: './header.html',
})
export class HeaderComponent {
  @Output() openSidebar = new EventEmitter<void>();

  auth           = inject(AuthService);
  profileDialog  = inject(FiscalProfileDialogService);
  private router = inject(Router);
  dropdownOpen   = signal(false);
  notifsOpen     = signal(false);

  notifications: { id: number; type: string; icon: IconName; title: string; desc: string; time: string; unread: boolean }[] = [

  ];

  toggleDropdown(e: Event) {
    e.stopPropagation();
    this.notifsOpen.set(false);
    this.dropdownOpen.update(v => !v);
  }

  toggleNotifs(e: Event) {
    e.stopPropagation();
    this.dropdownOpen.set(false);
    this.notifsOpen.update(v => !v);
  }

  @HostListener('document:click')
  onDocumentClick() {
    this.dropdownOpen.set(false);
    this.notifsOpen.set(false);
  }

  private pageMap: Record<string, { title: string; icon: IconName }> = {
    '/dashboard':          { title: 'Panel de control', icon: 'arrows-pointing-in' },
    '/users':              { title: 'Usuarios',         icon: 'users' },
    '/services':           { title: 'Servicios',        icon: 'bolt' },
    '/comparison-history': { title: 'Comparaciones',   icon: 'chart-bar' },
    '/supplies':           { title: 'Suministros',      icon: 'document-check' },
    '/new-supply':         { title: 'Nuevo suministro', icon: 'document-plus' },
    '/comparator':         { title: 'Comparador',       icon: 'arrow-path' },
    '/billing':            { title: 'Facturación',      icon: 'banknotes' },
    '/providers':          { title: 'Proveedores',      icon: 'building-storefront' },
    '/stats':              { title: 'Estadísticas',     icon: 'chart-pie' },
  };

  /** '/services/tarifas/:id' no tiene entrada exacta en pageMap (id dinámico) — cae en el mismo grupo que '/services' */
  private currentPageEntry(): { title: string; icon: IconName } | undefined {
    const url = this.router.url;
    if (this.pageMap[url]) return this.pageMap[url];
    if (url.startsWith('/services/tarifas')) return this.pageMap['/services'];
    return undefined;
  }

  getPageTitle(): string {
    return this.currentPageEntry()?.title ?? 'Portal Admin';
  }

  getPageIcon(): IconName {
    return this.currentPageEntry()?.icon ?? 'home';
  }

  /** Saludo según la hora, como el panel de la web ("Buenos días, Lucía") */
  greeting(): string {
    // En el panel la página ya saluda ("Hola, …"); aquí basta con la marca
    if (this.router.url.startsWith('/dashboard')) return 'Portal Basiko';
    const h = new Date().getHours();
    const saludo = h < 13 ? 'Buenos días' : h < 21 ? 'Buenas tardes' : 'Buenas noches';
    const name = this.auth.currentUser()?.name?.split(' ')[0];
    return name ? `${saludo}, ${name}` : saludo;
  }

  getInitial(): string {
    const user = this.auth.currentUser();
    if (user?.name)  return user.name.charAt(0).toUpperCase();
    if (user?.email) return user.email.charAt(0).toUpperCase();
    return 'A';
  }

  notifItemClasses(unread: boolean): string {
    const base = 'flex items-start gap-3 py-3 px-4 border-b border-sx-border last:border-b-0 transition-colors relative cursor-pointer';
    return unread ? `${base} bg-sx-primary-bg/60 hover:bg-sx-primary-bg` : `${base} hover:bg-(--sx-raised)`;
  }

  notifIconWrapClasses(type: string): string {
    const base = 'w-8.5 h-8.5 rounded-[10px] shrink-0 flex items-center justify-center';
    const variants: Record<string, string> = {
      info:    'bg-sx-primary-bg text-sx-primary',
      success: 'bg-sx-green/10 text-sx-green',
      warning: 'bg-sx-amber/10 text-sx-amber',
      danger:  'bg-sx-red/[0.09] text-sx-red',
    };
    return `${base} ${variants[type] ?? variants['info']}`;
  }
}
