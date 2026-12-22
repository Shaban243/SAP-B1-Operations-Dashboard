import { BadGatewayException, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosInstance } from 'axios';
import { ODataPage, PagedResult } from './sap.types';
import { safeEntitySet } from './odata.util';
 
@Injectable()
export class SapClientService implements OnModuleDestroy {
  private readonly log = new Logger(SapClientService.name);
  private readonly http: AxiosInstance;
  private cookies = '';
  private loginPromise?: Promise<void>;
  private lastLoginAt = 0;
  constructor(private readonly config: ConfigService) {
    const baseURL = this.config.getOrThrow<string>('SAP_BASE_URL').replace(/\/$/, '');
    if (!baseURL.startsWith('https://')) throw new Error('SAP requires HTTPS.');
    this.http = axios.create({
      baseURL, timeout: this.config.get<number>('SAP_TIMEOUT_MS', 15000),
      // Axios verifies certificates by default. Never disable TLS verification.
      maxRedirects: 0, headers: { Accept: 'application/json' },
    });
  }
 
  async ensureSession(): Promise<void> {
    const skew = this.config.get<number>('SAP_SESSION_REFRESH_SKEW_SECONDS', 60) * 1000;
    if (this.cookies && Date.now() - this.lastLoginAt < 25 * 60 * 1000 - skew) return;
    if (!this.loginPromise) {
      this.loginPromise = this.login().finally(() => { this.loginPromise = undefined; });
    }
    await this.loginPromise;
  }
 
  private async login(): Promise<void> {
    const response = await this.http.post('/Login', {
      CompanyDB: this.config.getOrThrow('SAP_COMPANY_DB'),
      UserName: this.config.getOrThrow('SAP_USERNAME'),
      Password: this.config.getOrThrow('SAP_PASSWORD'),
    });
    const setCookie = response.headers['set-cookie'] as string[] | undefined;
    if (!setCookie?.length) throw new Error('SAP login response did not include a session cookie.');
    this.cookies = setCookie.map(c => c.split(';')[0]).join('; ');
    this.lastLoginAt = Date.now();
    this.log.log('SAP Service Layer session established.');
  }
 
  /** SAP Service Layer major version from SAP_BASE_URL (".../b1s/v1" or ".../b1s/v2"). */
  get serviceLayerVersion(): 1 | 2 {
    return /\/b1s\/v1\/?$/i.test(this.config.getOrThrow<string>('SAP_BASE_URL')) ? 1 : 2;
  }
 
  async get<T>(path: string, params?: Record<string, string | number>, pageSize?: number): Promise<T> {
    await this.ensureSession();
    const headers = (): Record<string, string> => ({
      Cookie: this.cookies,
      ...(pageSize ? { Prefer: `odata.maxpagesize=${pageSize}` } : {}),
    });
    try {
      try {
        const response = await this.http.get<T>(path, { params, headers: headers() });
        return response.data;
      } catch (error: any) {
        if (error?.response?.status === 401 || error?.response?.status === 301) {
          this.cookies = '';
          await this.ensureSession();
          const retry = await this.http.get<T>(path, { params, headers: headers() });
          return retry.data;
        }
        throw error;
      }
    } catch (error: any) {
      // Pass SAP's own error text through, so the dashboard and the terminal show the real reason.
      const sapMsg = SapClientService.sapErrorMessage(error);
      this.log.error(`SAP GET ${path} failed: ${sapMsg}${params ? ` | params=${JSON.stringify(params)}` : ''}`);
      throw new BadGatewayException(`SAP error: ${sapMsg}`);
    }
  }
 
  static sapErrorMessage(error: any): string {
    const data = error?.response?.data;
    const raw = data?.error?.message?.value ?? data?.error?.message ?? data?.message ?? error?.message ?? 'Unknown SAP error';
    const code = data?.error?.code;
    const status = error?.response?.status;
    return `${typeof raw === 'string' ? raw : JSON.stringify(raw)}${code !== undefined ? ` (SAP code ${code})` : ''}${status ? ` [HTTP ${status}]` : ''}`;
  }
 
  async getPaged<T>(entity: string, params: Record<string, string | number>): Promise<PagedResult<T>> {
    const entitySet = safeEntitySet(entity);
    const maxPages = this.config.get<number>('SAP_MAX_PAGES', 20);
    const items: T[] = [];
    let nextPath: string | undefined = `/${entitySet}`;
    let nextParams: Record<string, string | number> | undefined = params;
    let pagesRead = 0;
    // Ask SAP for bigger pages (default is only 20 rows) so large lists need fewer round trips.
    const pageSize = Math.min(Math.max(Number(params['$top']) || 0, Number(this.config.get('SAP_PAGE_SIZE', 100)) || 100), 1000);
    while (nextPath && pagesRead < maxPages) {
      const page: ODataPage<T> = await this.get<ODataPage<T>>(nextPath, nextParams, pageSize);
      items.push(...(Array.isArray(page.value) ? page.value : []));
      pagesRead++;
      const next: unknown = page['@odata.nextLink'] ?? page['odata.nextLink'];
      if (typeof next === 'string' && next.length) {
        // Only follow relative links on this Service Layer origin; never arbitrary hosts.
        // Trailing slash matters: v2 returns links relative to the service root (e.g. "Invoices?$skip=20").
        const baseUrl = this.config.getOrThrow<string>('SAP_BASE_URL').replace(/\/?$/, '/');
        const parsed: URL = new URL(next, baseUrl);
        const base = new URL(baseUrl);
        if (parsed.origin !== base.origin || !parsed.pathname.startsWith(base.pathname.replace(/\/$/, '') + '/')) {
          throw new Error('SAP returned an unexpected pagination URL; refusing to follow it.');
        }
        nextPath = parsed.pathname.slice(base.pathname.replace(/\/$/, '').length) + parsed.search;
        nextParams = undefined;
      } else {
        nextPath = undefined;
      }
    }
    return { items, pagesRead, truncated: Boolean(nextPath) };
  }
 
  sessionStatus() { return { authenticated: Boolean(this.cookies) }; }
  async onModuleDestroy() {
    if (this.cookies) {
      try { await this.http.post('/Logout', {}, { headers: { Cookie: this.cookies } }); } catch { /* best effort */ }
    }
    this.cookies = '';
  }
}