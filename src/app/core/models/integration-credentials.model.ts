import { ExternalIntegrationCode } from './provider.model';

export type ProviderAuthType = 'UsernamePassword' | 'ApiKey';

export interface IntegrationCredentialsStatus {
  integrationCode: ExternalIntegrationCode;
  authType:        ProviderAuthType | null;
  username:        string | null;
  updatedAt:       string | null;
  updatedByUserId: string | null;
}

export interface UpdateIntegrationCredentialsDto {
  authType:  ProviderAuthType;
  username?: string | null;
  secret:    string;
}
