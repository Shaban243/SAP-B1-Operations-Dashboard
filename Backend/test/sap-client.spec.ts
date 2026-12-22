import { SapClientService } from '../src/sap/sap-client.service';
describe('SAP client session handling', () => {
  it('does not expose session cookies in status', () => {
    const config: any = { getOrThrow: (k: string) => ({ SAP_BASE_URL: 'https://sap.invalid/b1s/v2' } as any)[k],
      get: (_k: string, fallback: any) => fallback };
    const client = new SapClientService(config);
    expect(client.sessionStatus()).toEqual({ authenticated: false });
  });
});