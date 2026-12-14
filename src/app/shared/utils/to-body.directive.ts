import { Directive, ElementRef, OnDestroy, OnInit, inject } from '@angular/core';

/**
 * Mueve el elemento al final de <body> mientras existe. Sirve para ventanas superpuestas que viven
 * dentro de otra ventana con transform/animación: ahí `position: fixed` queda atrapado en el padre
 * y la ventana no se centra en la pantalla.
 */
@Directive({ selector: '[appToBody]', standalone: true })
export class ToBody implements OnInit, OnDestroy {
  private el = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;
  ngOnInit() { document.body.appendChild(this.el); }
  ngOnDestroy() { this.el.remove(); }
}
