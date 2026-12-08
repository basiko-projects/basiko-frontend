import { Injectable, signal } from '@angular/core';

/** Estado global del pop up «¿Necesitas ayuda?» — se abre desde la tarjeta de ayuda del menú (escritorio y móvil) */
@Injectable({ providedIn: 'root' })
export class HelpDialogService {
  visible = signal(false);
  open()  { this.visible.set(true); }
  close() { this.visible.set(false); }
}
