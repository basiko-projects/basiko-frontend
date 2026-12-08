import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

/** Bloquea /agencies (gestión de Agencies de un Collaborator) para cualquier otro rol — Admin ya ve todo desde
 *  /users, y una Agency no gestiona otras Agencies. */
export const collaboratorGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.isCollaborator()) return true;
  return router.createUrlTree(['/dashboard']);
};
