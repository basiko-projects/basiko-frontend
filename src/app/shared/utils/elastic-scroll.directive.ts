import { Directive, ElementRef, NgZone, OnDestroy, inject } from '@angular/core';

/**
 * Rebote elástico al llegar al principio o al final de un contenedor con scroll.
 * Si se sigue desplazando con la rueda o el trackpad estando ya en el borde, el contenido
 * se estira un poco (cada vez con más resistencia) y vuelve a su sitio con un muelle suave.
 * Se desactiva con «reducir movimiento» y en Safari, que ya rebota por sí mismo.
 */
@Directive({ selector: '[appElasticScroll]', standalone: true })
export class ElasticScroll implements OnDestroy {
  private el = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;
  private pull = 0;            // desplazamiento acumulado más allá del borde (con signo)
  private releaseTimer = 0;
  private endTimer = 0;
  private readonly MAX = 70;   // estiramiento máximo en px
  private readonly K = 220;    // cuanto mayor, más cuesta estirar
  private lastDy = 0;          // para detectar la inercia del trackpad (eventos cada vez más flojos)
  private startedAt = 0;       // cuándo empezó a estirarse
  private ignoreUntil = 0;     // tras soltar, se ignora la inercia que sigue llegando

  private onWheel = (e: WheelEvent) => {
    if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    const el = this.el;
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    const atTop = el.scrollTop <= 0;
    const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
    const pushing = (atBottom && dy > 0) || (atTop && dy < 0);

    // Si se está tirando y el gesto cambia de sentido, se suelta en seguida
    if (!pushing) { if (this.pull) this.release(); return; }

    // La inercia del trackpad sigue mandando eventos casi un segundo: no deben mantenerlo estirado
    const now = performance.now();
    if (now < this.ignoreUntil) { this.ignoreUntil = now + 120; return; }
    if (!this.pull) this.startedAt = now;
    const fading = this.pull !== 0 && Math.abs(dy) < Math.abs(this.lastDy) * 0.9;
    this.lastDy = dy;
    if (fading || now - this.startedAt > 180) { this.release(); this.ignoreUntil = now + 120; return; }

    this.pull += dy;
    const sign = Math.sign(this.pull);
    const offset = this.MAX * (1 - Math.exp(-Math.abs(this.pull) / this.K));
    const content = this.content;
    if (!content) return;
    clearTimeout(this.endTimer);
    // En su propia capa mientras dura el rebote: mover la capa es barato; sin esto se redibuja toda la página en cada fotograma
    if (content.style.willChange !== 'transform') content.style.willChange = 'transform';
    content.style.transition = 'none';
    content.style.transform = `translate3d(0, ${-sign * offset}px, 0)`;

    clearTimeout(this.releaseTimer);
    this.releaseTimer = window.setTimeout(() => this.release(), 60);
  };

  /** Mientras se hace scroll se desactiva el ratón sobre el contenido: así no se repintan los efectos
   *  :hover de cada fila que pasa por debajo del cursor (es lo que más frena el scroll en tablas largas). */
  private scrollIdle = 0;
  private onScroll = () => {
    if (!this.el.classList.contains('is-scrolling')) this.el.classList.add('is-scrolling');
    clearTimeout(this.scrollIdle);
    this.scrollIdle = window.setTimeout(() => this.el.classList.remove('is-scrolling'), 140);
  };

  constructor() {
    const zone = inject(NgZone);
    zone.runOutsideAngular(() => this.el.addEventListener('scroll', this.onScroll, { passive: true }));
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const safari = /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent);
    // PRUEBA: rebote desactivado para comprobar si es lo que hace ir el scroll a tirones.
    // Para volver a activarlo: localStorage.setItem('basiko_bounce', '1') en la consola y recargar.
    const bounce = localStorage.getItem('basiko_bounce') === '1';
    if (reduce || safari || !bounce) return;
    zone.runOutsideAngular(() => this.el.addEventListener('wheel', this.onWheel, { passive: true }));
  }

  private get content(): HTMLElement | null { return this.el.firstElementChild as HTMLElement | null; }

  private release() {
    clearTimeout(this.releaseTimer);
    this.pull = 0;
    this.lastDy = 0;
    const content = this.content;
    if (!content || !content.style.transform) return;
    // Muelle con un pequeño rebote de vuelta
    content.style.transition = 'transform 380ms cubic-bezier(0.25, 1.3, 0.4, 1)';
    content.style.transform = 'translate3d(0, 0, 0)';
    // Al terminar se quita el transform para no afectar a los elementos fijos (modales)
    this.endTimer = window.setTimeout(() => {
      content.style.transition = '';
      content.style.transform = '';
      content.style.willChange = '';
    }, 400);
  }

  ngOnDestroy() {
    this.el.removeEventListener('wheel', this.onWheel);
    this.el.removeEventListener('scroll', this.onScroll);
    clearTimeout(this.scrollIdle);
    clearTimeout(this.releaseTimer);
    clearTimeout(this.endTimer);
  }
}
