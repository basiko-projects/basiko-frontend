import { HttpErrorResponse, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { delay } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { Supply, SupplyStatus } from '../models/supply.model';

/**
 * SOLO PARA DESARROLLO EN LOCAL. Si environment.mockSupplies es true, /api/supplies responde con suministros
 * inventados en vez de llamar al servidor: nada sale del navegador ni se envía a ninguna compañía.
 * environment.ts (local) no se sube al repositorio y los entornos sandbox/prod no tienen la marca, así que
 * fuera de tu ordenador esto nunca se activa.
 */
const enabled = !environment.production && !!(environment as { mockSupplies?: boolean }).mockSupplies;

export const mockSuppliesInterceptor: HttpInterceptorFn = (req, next) => {
  if (!enabled) return next(req);
  const base = `${environment.apiUrl}/supplies`;
  const path = req.url.split('?')[0];
  if (path !== base && !path.startsWith(base + '/')) return next(req);
  const m = path.slice(environment.apiUrl.length).match(/^\/supplies(?:\/([^/]+))?(?:\/(.+))?$/);
  if (!m) return next(req);
  showBadge();

  const [, id, action] = m;
  const db = data();
  const ok = <T>(body: T) => of(new HttpResponse({ status: 200, body })).pipe(delay(350));

  // Listado con filtros y paginación
  if (req.method === 'GET' && !id) {
    const p = req.params;
    let items = [...db];
    const st = p.get('status'); if (st) items = items.filter(s => s.status === st);
    const ty = p.get('serviceType'); if (ty) items = items.filter(s => s.serviceType === ty);
    const uid = p.get('userId'); if (uid) items = items.filter(s => s.userId === uid);
    const name = p.get('userName')?.toLowerCase(); if (name) items = items.filter(s => s.userFullName.toLowerCase().includes(name) || s.holderName.toLowerCase().includes(name));
    const mail = p.get('userEmail')?.toLowerCase(); if (mail) items = items.filter(s => s.userEmail.toLowerCase().includes(mail));
    const from = p.get('dateFrom'); if (from) items = items.filter(s => s.createdAt >= from);
    const to = p.get('dateTo'); if (to) items = items.filter(s => s.createdAt.slice(0, 10) <= to);
    const page = +(p.get('page') || 1), size = +(p.get('pageSize') || 10);
    const totalPages = Math.max(1, Math.ceil(items.length / size));
    return ok({ items: items.slice((page - 1) * size, page * size), totalCount: items.length, page, pageSize: size, totalPages, hasNextPage: page < totalPages, hasPreviousPage: page > 1 });
  }

  // El envío a compañías nunca se intenta con datos de prueba
  if (action === 'external-submission' || action === 'external-submission/retry') {
    return throwError(() => new HttpErrorResponse({ status: 404, url: req.url, error: { message: 'Sin envío externo (datos de prueba)' } })).pipe(delay(200));
  }

  const s = db.find(x => x.id === id);
  if (req.method === 'POST' && s && action === 'complete') {
    s.status = 'Optimized'; s.optimizedAt = new Date().toISOString(); s.updatedAt = s.optimizedAt;
    return ok({ id: s.id, status: s.status, optimizedAt: s.optimizedAt });
  }
  if (req.method === 'POST' && s && action === 'cancel') {
    s.status = 'Cancelled'; s.cancelledAt = new Date().toISOString(); s.cancellationReason = (req.body as { reason?: string } | null)?.reason ?? null;
    return ok({ id: s.id, status: s.status, cancelledAt: s.cancelledAt });
  }
  if (req.method === 'POST' && (id === 'validate-iban' || id === 'validate-phone')) return ok({ isValid: true, message: 'Correcto (datos de prueba)' });
  if (req.method === 'GET' && s) return ok(s);

  // Altas y el resto: no se tocan, para no crear nada en el servidor por error
  return throwError(() => new HttpErrorResponse({ status: 400, url: req.url, error: { message: 'Con datos de prueba activados no se dan altas reales.' } })).pipe(delay(300));
};

let cache: Supply[] | null = null;
function data(): Supply[] {
  if (cache) return cache;
  const names = ['Carlos Pérez Ruiz', 'Lucía Gómez Martín', 'Pablo Díaz Serrano', 'Irene Vidal Soler', 'Marta Navarro Gil', 'Jorge Romero Cano', 'Ana Torres Molina', 'David Sánchez Ortega', 'Elena Castro Vega', 'Sergio Marín Rubio',
    'Laura Iglesias Peña', 'Andrés Moreno Fuentes', 'Nuria Herrero Campos', 'Raúl Domínguez León', 'Cristina Ramos Prieto', 'Iván Gil Calvo', 'Paula Lorenzo Méndez', 'Óscar Cabrera Nieto', 'Silvia Pascual Vera', 'Hugo Santos Lozano',
    'Beatriz Mora Crespo', 'Daniel Ortiz Bravo', 'Clara Rojas Medina', 'Víctor Esteban Sáez', 'Rocío Blanco Duran', 'Álvaro Garrido Pastor', 'Julia Arias Gallego', 'Manuel Rey Carmona', 'Sara Fuentes Ibáñez', 'Tomás Herrera Montero',
    'Inés Benítez Soto', 'Diego Aguilar Rivas', 'Noelia Cruz Moya', 'Alberto Parra Vargas', 'Carmen Sanz Reyes', 'Rubén Peña Lara'];
  const streets = ['C/ Colón 12', 'Av. del Puerto 45', 'C/ Russafa 8', 'Gran Vía 3', 'C/ Mayor 27', 'Av. Blasco Ibáñez 110', 'C/ de la Paz 19', 'Pl. del Ayuntamiento 4', 'C/ Xàtiva 15', 'Av. Aragón 33'];
  const places: [string, string, string][] = [['Valencia', 'Valencia', '46001'], ['Madrid', 'Madrid', '28013'], ['Sevilla', 'Sevilla', '41001'], ['Alicante', 'Alicante', '03001'], ['Castellón de la Plana', 'Castellón', '12001'], ['Murcia', 'Murcia', '30001'], ['Barcelona', 'Barcelona', '08001']];
  const users: [string, string, string][] = [['u-1', 'Lucía García', 'lucia@basiko.es'], ['u-2', 'Marcos Ferrer', 'marcos@basiko.es'], ['u-3', 'Elena Ruiz', 'elena@basiko.es']];
  const statuses: SupplyStatus[] = ['Optimized', 'Optimized', 'InProgress', 'Pending', 'Optimized', 'PendingIdentityVerification', 'InProgress', 'Optimized', 'Cancelled', 'Pending'];
  const dnis = ['12345678Z', '48291037K', '70219384L', '33104952P', '51823094T', '09283746R'];
  const now = Date.now(), day = 86400000;
  cache = names.map((n, i) => {
    const gas = i % 4 === 3;
    const [loc, prov, cp] = places[i % places.length];
    const [uid, uname, umail] = users[i % users.length];
    const status = statuses[i % statuses.length];
    const created = new Date(now - (i * 2.6 + 0.4) * day).toISOString();
    const mail = n.split(' ').slice(0, 2).join('.').toLowerCase().normalize('NFD').replace(/[^a-z.]/g, '') + '@correo.es';
    return {
      id: `mock-${i + 1}`, userId: uid, userFullName: uname, userEmail: umail,
      holderName: n, holderEmail: mail, holderPhone: `+34 6${String(10000000 + i * 7919123).slice(0, 2)} ${String(100 + i * 37).slice(-3)} ${String(200 + i * 53).slice(-3)}`,
      holderDni: dnis[i % dnis.length], holderIban: 'ES2531590054272106910611', isUserTheHolder: i % 5 === 0,
      isHolderChange: i % 3 === 1, hasActiveSupply: i % 7 !== 6,
      serviceType: gas ? 'GAS' : 'LUZ', serviceName: gas ? 'Gas RL.1' : 'Tarifa 2.0TD', tariffCode: gas ? 'RL.1' : (i % 6 === 5 ? '3.0TD' : '2.0TD'),
      cups: `ES00${gas ? '2300' : '2100'}000${String(7660611 + i * 1373).padStart(8, '0')}${'PKLMNQRT'[i % 8]}${'ABCDEFGH'[(i * 3) % 8]}`,
      street: streets[i % streets.length], floor: String((i % 6) + 1), door: 'ABCD'[i % 4], postalCode: cp, province: prov, locality: loc,
      providerId: 'prov-gana', providerName: 'Gana Energía',
      productId: gas ? 30 : (i % 3) + 1, productName: gas ? 'Gas Fijo' : ['Tarifa 24 horas', 'Tarifa Tres Periodos', 'Tarifa Ahorro Plus'][i % 3],
      estimatedSavings: status === 'Cancelled' ? 0 : [214, 96, 310, 150, 88, 265, 132, 190, 74, 238][i % 10],
      status, originFlow: i % 2 ? 'ManualStaff' : 'InvoiceOcr', comparisonHistoryId: null,
      dniFrontDocumentId: null, dniBackDocumentId: null,
      optimizedAt: status === 'Optimized' ? new Date(Date.parse(created) + 3 * day).toISOString() : null,
      cancellationReason: status === 'Cancelled' ? 'El cliente decidió no cambiar' : null,
      cancelledAt: status === 'Cancelled' ? new Date(Date.parse(created) + 2 * day).toISOString() : null,
      createdAt: created, updatedAt: new Date(Date.parse(created) + day).toISOString(),
    } as Supply;
  });
  return cache;
}

/** Aviso fijo para que no se confundan los datos de prueba con los reales */
function showBadge() {
  if (document.getElementById('mock-badge')) return;
  const b = document.createElement('div');
  b.id = 'mock-badge';
  b.textContent = 'Suministros de prueba (solo en local)';
  b.style.cssText = 'position:fixed;bottom:10px;left:50%;transform:translateX(-50%);z-index:3000;padding:7px 12px;border-radius:999px;background:#FEF3C7;color:#92400E;font:600 12px/1 system-ui,sans-serif;box-shadow:0 6px 20px -8px rgba(0,0,0,.3);pointer-events:none';
  document.body.appendChild(b);
}
