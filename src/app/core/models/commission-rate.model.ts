/** Tipos de servicio del módulo de comisiones fijas (/api/service-commission-rates) — en inglés, tal cual los
 *  pide el backend; no confundir con CategoryCode (LUZ/GAS/MOVIL/INTERNET) del módulo de suministros. */
export type CommissionServiceType = 'LUZ' | 'GAS' | 'MOBILE' | 'INTERNET';

/** Fila de GET /api/service-commission-rates/{userId} — una por serviceType que ya tenga configurado; puede venir
 *  vacío si todavía no se le asignó nada (en ese caso se usa la comisión por defecto del producto/comparativa). */
export interface ServiceCommissionRate {
  id:               string;
  userId:           string;
  serviceType:      CommissionServiceType;
  amount:           number;
  assignedByUserId: string;
}

/** Body de PUT /api/service-commission-rates/{userId} — crea o actualiza (upsert) una tarifa.
 *  Un Collaborator asignándole a una de sus Agencies no puede poner más de lo que él mismo tiene configurado
 *  para ese mismo serviceType — el backend lo rechaza, esto no se valida en el frontend. */
export interface SetCommissionRateDto {
  serviceType: CommissionServiceType;
  amount:      number;
}
