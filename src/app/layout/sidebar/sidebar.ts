import { Component, HostListener, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { Icon, IconName } from '../../shared/components/icon/icon';
import { FiscalProfileDialogService } from '../../shared/services/fiscal-profile-dialog.service';
import { HelpDialogService } from '../../shared/services/help-dialog.service';

interface NavItem {
  label: string;
  icon:  string;
  /** 'hero' = Icon (Heroicons), sin especificar = PrimeIcons (icon trae la clase pi-* completa) */
  iconSet?: 'hero';
  route: string;
  badge?: number;
}

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, Icon],
  templateUrl: './sidebar.html',
})
export class SidebarComponent {
  auth          = inject(AuthService);
  profileDialog = inject(FiscalProfileDialogService);
  help          = inject(HelpDialogService);
  menuOpen      = signal(false);

  toggleMenu(e: Event) {
    e.stopPropagation();
    this.menuOpen.update(v => !v);
  }

  @HostListener('document:click')
  onDocumentClick() { this.menuOpen.set(false); }

  commercialItems: NavItem[] = [
    { label: 'Panel de control',  icon: 'arrows-pointing-in', iconSet: 'hero', route: '/dashboard' },
    { label: 'Suministros',       icon: 'inbox',              iconSet: 'hero', route: '/supplies' },
    { label: 'Nuevo suministro',  icon: 'plus-circle',        iconSet: 'hero', route: '/new-supply' },
    { label: 'Comparador',        icon: 'arrow-path',         iconSet: 'hero', route: '/comparator' },
    { label: 'Facturación',       icon: 'banknotes',          iconSet: 'hero', route: '/billing' },
  ];

  adminItems: NavItem[] = [
    { label: 'Servicios',    icon: 'pi-bolt', route: '/services' },
    { label: 'Proveedores',  icon: 'building-storefront', iconSet: 'hero', route: '/providers' },
    { label: 'Estadísticas', icon: 'chart-pie', iconSet: 'hero', route: '/stats' },
    { label: 'Usuarios',     icon: 'user',      iconSet: 'hero', route: '/users' },
  ];

  asIconName(icon: string): IconName {
    return icon as IconName;
  }

  getInitial(): string {
    const user = this.auth.currentUser();
    if (user?.name)  return user.name.charAt(0).toUpperCase();
    if (user?.email) return user.email.charAt(0).toUpperCase();
    return 'A';
  }
}
