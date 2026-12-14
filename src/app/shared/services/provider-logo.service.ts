import { Injectable, inject, signal } from '@angular/core';
import { ProvidersService } from '../../core/services/providers.service';
import { environment } from '../../../environments/environment';

type WithProvider = { providerId?: string | null; providerName?: string | null; providerLogoUrl?: string | null };

/**
 * Logo de la compañía de un producto. Los productos no siempre traen providerLogoUrl, así que se completa con
 * el catálogo de proveedores (el mismo que pinta la página Proveedores), por id o por nombre. Devuelve varias
 * direcciones posibles: si una no carga se prueba la siguiente (las relativas se resuelven contra la API).
 */
@Injectable({ providedIn: 'root' })
export class ProviderLogoService {
  private byId = signal(new Map<string, string>());
  private byName = signal(new Map<string, string>());
  private loaded = false;
  private providers = inject(ProvidersService);

  private load() {
    if (this.loaded) return;
    this.loaded = true;
    this.providers.getAll().subscribe({
      next: list => {
        const id = new Map<string, string>(), name = new Map<string, string>();
        for (const p of list ?? []) if (p.logoUrl) { id.set(String(p.id), p.logoUrl); name.set(norm(p.name), p.logoUrl); }
        this.byId.set(id); this.byName.set(name);
      },
      error: () => {},
    });
  }

  candidates(p: WithProvider | null | undefined): string[] {
    this.load();
    if (!p) return [];
    const raw = [p.providerId ? this.byId().get(String(p.providerId)) : undefined, this.byName().get(norm(p.providerName)), p.providerLogoUrl];
    const out: string[] = [];
    for (const u of raw) if (u) for (const c of resolveUrl(u)) if (!out.includes(c)) out.push(c);
    return out;
  }
}

function norm(s?: string | null) { return (s ?? '').trim().toLowerCase(); }

function resolveUrl(u: string): string[] {
  u = u.trim();
  if (/^(https?:|data:|blob:)/i.test(u)) return [u];
  if (u.startsWith('//')) return ['https:' + u];
  const api = new URL(environment.apiUrl);
  const path = u.replace(/^\/+/, '');
  const base = api.pathname.replace(/\/api\/?$/, '/').replace(/\/+$/, '/');
  return [`${api.origin}/${path}`, `${api.origin}${base}${path}`, `${api.origin}${api.pathname.replace(/\/+$/, '')}/${path}`];
}

export function initials(name?: string | null): string {
  return (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
}
