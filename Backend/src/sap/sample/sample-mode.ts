import { ConfigService } from '@nestjs/config';

/** Built-in sample data, no SAP server, no token, no emails sent. See config/env.validation.ts. */
export function usesSampleData(config: Pick<ConfigService, 'get'>): boolean {
  return String(config.get('USE_SAMPLE_DATA') ?? 'false') === 'true';
}
