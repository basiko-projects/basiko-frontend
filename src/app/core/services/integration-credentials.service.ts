import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { ExternalIntegrationCode } from '../models/provider.model';
import { IntegrationCredentialsStatus, UpdateIntegrationCredentialsDto } from '../models/integration-credentials.model';
import { Observable } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class IntegrationCredentialsService {
  private url = `${environment.apiUrl}/admin/providers`;

  constructor(private http: HttpClient) {}

  getCredentials(code: ExternalIntegrationCode): Observable<IntegrationCredentialsStatus> {
    return this.http.get<IntegrationCredentialsStatus>(`${this.url}/${code}/credentials`);
  }

  updateCredentials(code: ExternalIntegrationCode, dto: UpdateIntegrationCredentialsDto): Observable<void> {
    return this.http.put<void>(`${this.url}/${code}/credentials`, dto);
  }
}
