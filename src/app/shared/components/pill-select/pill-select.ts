import { Component, EventEmitter, Input, Output } from '@angular/core';
import { PopoverModule, Popover } from 'primeng/popover';
import { Icon } from '../icon/icon';
import { BasikoLoader } from '../basiko-loader/basiko-loader';

/** Opción del selector: color del punto (cualquier color CSS) y una línea de ayuda opcional bajo la etiqueta */
export interface PillOption<T = string> {
  value: T;
  label: string;
  color?: string;
  hint?: string;
}

/**
 * Selector compacto para celdas de tabla (estado, rol…): punto de color + texto + flecha, todo un mismo botón.
 * Abre un menú con el estilo del portal. Si no hay otra opción a la que cambiar, se muestra como texto fijo.
 * No cambia `value` por sí mismo: emite `changed` y el padre actualiza el valor cuando el backend confirma.
 */
@Component({
  selector: 'app-pill-select',
  standalone: true,
  imports: [PopoverModule, Icon, BasikoLoader],
  templateUrl: './pill-select.html',
})
export class PillSelect<T = string> {
  @Input({ required: true }) value!: T;
  @Input({ required: true }) options: PillOption<T>[] = [];
  @Input() disabled = false;
  /** Guardando: muestra un indicador en lugar del punto y bloquea el menú */
  @Input() loading = false;
  @Input() ariaLabel = '';
  @Output() changed = new EventEmitter<T>();

  open = false;

  get current(): PillOption<T> | undefined { return this.options.find(o => o.value === this.value); }
  /** Hay algo que elegir además del valor actual */
  get selectable(): boolean { return this.options.some(o => o.value !== this.value); }
  get interactive(): boolean { return this.selectable && !this.disabled && !this.loading; }

  toggle(ev: Event, pop: Popover) {
    ev.stopPropagation();
    if (this.interactive) pop.toggle(ev);
  }

  pick(o: PillOption<T>, pop: Popover) {
    pop.hide();
    if (o.value !== this.value) this.changed.emit(o.value);
  }
}
