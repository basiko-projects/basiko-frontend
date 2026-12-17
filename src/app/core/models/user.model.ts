/** Agency es nuevo: da de alta suministros, igual que antes hacía un Collaborator. Un Collaborator pasa a ser un
 *  rol de gestión — puede dar de alta suministros él mismo Y crear/gestionar Agencies bajo sí mismo. Jerarquía
 *  fija de 2 niveles: Admin → Collaborator → Agency (una Agency puede no tener Collaborator: "agencia directa"). */
export type UserRole = 'Admin' | 'Client' | 'Collaborator' | 'Agency';

export interface UserItem {
  id:         string;
  fullName:   string;
  email:      string;
  phone:      string | null;
  role:       UserRole;
  isActive:   boolean;
  isVerified: boolean;
  createdAt:  string;
  /** Solo tiene valor si role === 'Agency' y depende de un Collaborator */
  parentCollaboratorId: string | null;
}

export interface UsersPagedResponse {
  items:          UserItem[];
  totalCount:     number;
  page:           number;
  pageSize:       number;
  totalPages:     number;
  hasNextPage:    boolean;
  hasPreviousPage: boolean;
}

export interface UserFilters {
  role?:       UserRole;
  isActive?:   boolean;
  isVerified?: boolean;
  page?:       number;
  pageSize?:   number;
  /** Solo Admin — trae las Agencies de este Collaborator puntual (al desplegarlo en la tabla) */
  parentCollaboratorId?: string;
}

export interface CreateUserDto {
  fullName: string;
  email:    string;
  phone:    string;
  password: string;
  role:     'Admin' | 'Collaborator' | 'Agency';
  /** Solo si role === 'Agency' — opcional, asigna un Collaborator de entrada (si no, la Agency queda "directa") */
  parentCollaboratorId?: string;
}

/** Body de POST /api/users cuando lo llama un Collaborator — el backend ignora cualquier role/parentCollaboratorId
 *  que se le mande: siempre crea una Agency con parentCollaboratorId = el propio Collaborator. Tampoco lleva
 *  password — la Agency la elige ella misma desde el correo de alta. */
export interface CreateAgencyDto {
  fullName: string;
  email:    string;
  phone:    string;
}

export interface CreateUserResponse {
  id:        string;
  fullName:  string;
  email:     string;
  phone:     string | null;
  role:      UserRole;
  parentCollaboratorId: string | null;
}

export interface UpdateUserDto {
  fullName: string;
  email:    string;
  phone:    string;
  role:     'Admin' | 'Collaborator' | 'Agency';
  isActive: boolean;
}

export interface ChangeRoleResponse {
  userId: string;
  role:   UserRole;
}

/** Respuesta de POST /api/users/{id}/reset-password — el backend genera la contraseña y la manda por email,
 *  no se puede elegir una propia desde el panel */
export interface ResetPasswordResponse {
  message: string;
}
