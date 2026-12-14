import { IconName } from '../shared/components/icon/icon';

/** Elementos del menú clásico (una sola columna) */
export interface NavItem { label: string; icon: IconName; route: string; }

export const NAV_MAIN: NavItem[] = [
  { label: 'Panel de control', icon: 'arrows-pointing-in', route: '/dashboard' },
  { label: 'Suministros',      icon: 'inbox',              route: '/supplies' },
  { label: 'Nuevo suministro', icon: 'plus-circle',        route: '/new-supply' },
  { label: 'Comparador',       icon: 'arrow-path',         route: '/comparator' },
  { label: 'Facturación',      icon: 'banknotes',          route: '/billing' },
];

export const NAV_ADMIN: NavItem[] = [
  { label: 'Servicios',    icon: 'bolt',                route: '/services' },
  { label: 'Proveedores',  icon: 'building-storefront', route: '/providers' },
  { label: 'Estadísticas', icon: 'chart-pie',           route: '/stats' },
  { label: 'Usuarios',     icon: 'user',                route: '/users' },
];


export const NAV_COLLABORATOR: NavItem[] = [
  { label: 'Mis agencias', icon: 'building-storefront', route: '/agencies' },
];
