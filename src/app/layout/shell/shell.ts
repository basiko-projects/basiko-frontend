import { Component, signal, inject, HostListener, effect, DestroyRef } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs/operators';
import { SidebarComponent } from '../sidebar/sidebar';
import { SideNav } from '../side-nav/side-nav';
import { FiscalProfileDialog } from '../../shared/components/fiscal-profile-dialog/fiscal-profile-dialog';
import { Icon } from '../../shared/components/icon/icon';
import { HelpDialog } from '../../shared/components/help-dialog/help-dialog';
import { ElasticScroll } from '../../shared/utils/elastic-scroll.directive';

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, SidebarComponent, SideNav, FiscalProfileDialog, Icon, ElasticScroll, HelpDialog],
  templateUrl: './shell.html',
})
export class ShellComponent {
  drawerOpen = signal(false);

  /** Tono del menú lateral: claro por defecto; se cambia desde el menú de usuario */
  navTone = signal<'light' | 'dark'>(localStorage.getItem('basiko_nav_tone') === 'dark' ? 'dark' : 'light');
  setNavTone(t: 'light' | 'dark') { this.navTone.set(t); localStorage.setItem('basiko_nav_tone', t); }

  constructor() {
    // En móvil, el menú se cierra solo al navegar a otra página
    inject(Router).events
      .pipe(filter(e => e instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => this.drawerOpen.set(false));

    // El fondo de la página (lo que asoma al rebotar el scroll) sigue el tono del menú
    const root = document.documentElement;
    effect(() => { root.dataset['navTone'] = this.navTone(); });
    inject(DestroyRef).onDestroy(() => delete root.dataset['navTone']);
  }

  openSidebar()  { this.drawerOpen.set(true); }
  closeSidebar() { this.drawerOpen.set(false); }

  @HostListener('document:keydown.escape')
  onEscape() { this.drawerOpen.set(false); }
}
