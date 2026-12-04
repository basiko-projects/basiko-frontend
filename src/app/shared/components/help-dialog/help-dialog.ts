import { Component, HostListener, inject, signal } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { HelpDialogService } from '../../services/help-dialog.service';
import { NgTemplateOutlet } from '@angular/common';
import { Icon, IconName } from '../icon/icon';

interface Contact { key: string; label: string; value: string; hint: string; href: string; icon: IconName | 'whatsapp'; tone: string; external?: boolean; }
interface Tutorial { title: string; id: string; }

@Component({
  selector: 'app-help-dialog',
  standalone: true,
  imports: [Icon, NgTemplateOutlet],
  templateUrl: './help-dialog.html',
})
export class HelpDialog {
  readonly help = inject(HelpDialogService);
  private sanitizer = inject(DomSanitizer);
  copied = signal<string | null>(null);

  readonly contacts: Contact[] = [
    { key: 'wa',    label: 'WhatsApp', value: '+34 636 576 538',   hint: 'Lo más rápido',             href: 'https://wa.me/34636576538', icon: 'whatsapp', tone: 'bg-[#25D366]/12 text-[#128C4B]', external: true },
    { key: 'tel',   label: 'Teléfono', value: '+34 636 576 538',   hint: 'Llámanos directamente',     href: 'tel:+34636576538',          icon: 'phone',    tone: 'bg-sx-primary-bg text-sx-primary-text' },
    { key: 'mail',  label: 'Email',    value: 'soporte@basiko.es', hint: 'Te respondemos enseguida',  href: 'mailto:soporte@basiko.es',  icon: 'envelope', tone: 'bg-sx-surface-2 text-sx-text-2' },
  ];

  readonly tutorials: Tutorial[] = [
    { title: 'Tu primera alta, paso a paso',               id: 'kYuJOwP0VPE' },
    { title: 'Cómo seguir tus altas',                      id: 'Sz5jCBghfG0' },
    { title: 'Cómo cobras tus comisiones',                 id: '-TaJ2wY1ZJE' },
    { title: 'Cómo explicárselo a tu cliente en la entrega', id: 'PuCvkzXJY64' },
  ];

  /** Vídeo que se está reproduciendo dentro del pop up (null = lista) */
  playing = signal<Tutorial | null>(null);

  /** Miniatura en HD (1280×720); si el vídeo no la tiene, se cae a la de 480×360 */
  thumb(id: string)  { return `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`; }
  thumbFallback(ev: Event, id: string) {
    const img = ev.target as HTMLImageElement;
    const fallback = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
    if (img.src !== fallback) img.src = fallback;
  }
  embed(id: string): SafeResourceUrl {
    // Solo ids fijos de la lista de arriba: no entra nada del usuario
    return this.sanitizer.bypassSecurityTrustResourceUrl(`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`);
  }
  watch(id: string)  { return `https://youtu.be/${id}`; }

  copy(c: Contact, ev: Event) {
    ev.preventDefault(); ev.stopPropagation();
    navigator.clipboard?.writeText(c.value).then(() => {
      this.copied.set(c.key);
      setTimeout(() => { if (this.copied() === c.key) this.copied.set(null); }, 1400);
    }).catch(() => {});
  }

  close() { this.playing.set(null); this.help.close(); }

  @HostListener('document:keydown.escape') onEsc() {
    if (!this.help.visible()) return;
    if (this.playing()) this.playing.set(null); else this.close();
  }
}
