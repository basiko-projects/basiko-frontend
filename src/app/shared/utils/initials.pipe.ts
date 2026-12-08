import { Pipe, PipeTransform } from '@angular/core';

/** «Lucía García López» → «LG». Para los avatares de iniciales de las tablas. */
@Pipe({ name: 'initials', standalone: true })
export class InitialsPipe implements PipeTransform {
  transform(name: string | null | undefined): string {
    return (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  }
}
