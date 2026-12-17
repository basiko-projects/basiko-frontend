import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { UserFilters, UsersPagedResponse, CreateUserDto, CreateAgencyDto, CreateUserResponse, UpdateUserDto, UserRole, ChangeRoleResponse, ResetPasswordResponse } from '../models/user.model';
import { Observable } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class UsersService {
  private url = `${environment.apiUrl}/users`;

  constructor(private http: HttpClient) {}

  getAll(filters?: UserFilters): Observable<UsersPagedResponse> {
    let params = new HttpParams();
    if (filters?.role)                              params = params.set('role',       filters.role);
    if (filters?.isActive   !== undefined)          params = params.set('isActive',   filters.isActive);
    if (filters?.isVerified !== undefined)          params = params.set('isVerified', filters.isVerified);
    if (filters?.page)                              params = params.set('page',       filters.page);
    if (filters?.pageSize)                          params = params.set('pageSize',   filters.pageSize);
    if (filters?.parentCollaboratorId)              params = params.set('parentCollaboratorId', filters.parentCollaboratorId);
    return this.http.get<UsersPagedResponse>(this.url, { params });
  }

  create(dto: CreateUserDto): Observable<CreateUserResponse> {
    return this.http.post<CreateUserResponse>(this.url, dto);
  }

  /** POST /api/users llamado por un Collaborator — mismo endpoint que create(), pero sin password/role/
   *  parentCollaboratorId: el backend los ignora igual si se los mandara, así que ni se mandan. Siempre crea
   *  una Agency con parentCollaboratorId = el propio Collaborator. */
  createAgency(dto: CreateAgencyDto): Observable<CreateUserResponse> {
    return this.http.post<CreateUserResponse>(this.url, dto);
  }

  update(id: string, dto: UpdateUserDto): Observable<any> {
    return this.http.put(`${this.url}/${id}`, dto);
  }

  delete(id: string): Observable<any> {
    return this.http.delete(`${this.url}/${id}`);
  }

  /** PATCH /api/users/{id}/role — Admin — único mecanismo para cambiar el rol de un usuario */
  changeRole(id: string, role: UserRole): Observable<ChangeRoleResponse> {
    return this.http.patch<ChangeRoleResponse>(`${this.url}/${id}/role`, { role });
  }

  /** POST /api/users/{id}/reset-password — fuerza el reseteo: el backend genera la contraseña y la manda por
   *  email, no acepta una contraseña elegida desde el panel. Único mecanismo para cambiar la contraseña de un
   *  usuario ya existente — update() nunca manda password. */
  resetPassword(id: string): Observable<ResetPasswordResponse> {
    return this.http.post<ResetPasswordResponse>(`${this.url}/${id}/reset-password`, null);
  }
}
