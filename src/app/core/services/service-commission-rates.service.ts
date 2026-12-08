import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ServiceCommissionRate, SetCommissionRateDto } from '../models/commission-rate.model';

@Injectable({ providedIn: 'root' })
export class ServiceCommissionRatesService {
  private url = `${environment.apiUrl}/service-commission-rates`;

  constructor(private http: HttpClient) {}

  /** GET /api/service-commission-rates/{userId} — Admin puede pedir el de cualquiera; un Collaborator solo el
   *  suyo propio o el de una Agency con parentCollaboratorId == él mismo (403 si no). Una Agency nunca llama esto. */
  getRates(userId: string): Observable<ServiceCommissionRate[]> {
    return this.http.get<ServiceCommissionRate[]>(`${this.url}/${userId}`);
  }

  /** PUT /api/service-commission-rates/{userId} — upsert de una tarifa por serviceType */
  setRate(userId: string, dto: SetCommissionRateDto): Observable<ServiceCommissionRate> {
    return this.http.put<ServiceCommissionRate>(`${this.url}/${userId}`, dto);
  }
}
