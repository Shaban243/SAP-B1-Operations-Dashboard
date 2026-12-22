import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SapClientService } from '../sap-client.service';
import { PagedResult } from '../sap.types';
import { buildSampleData } from './sample-data';
import { SampleRow, queryRows } from './sample-odata';

/** Stands in for SapClientService when sample data is used. Reads it from memory and never opens a network connection. */
@Injectable()
export class SampleSapClientService extends SapClientService {
  private readonly sampleLog = new Logger('SampleData');
  private builtFor = '';
  private entities: Record<string, SampleRow[]> = {};

  constructor(config: ConfigService) {
    super(config);
    this.sampleLog.log('Using built-in sample data. No SAP server is contacted.');
  }

  /** Dates in the sample data are relative to today, so it is rebuilt when the day changes. */
  private rows(entity: string): SampleRow[] {
    const today = new Date().toISOString().slice(0, 10);
    if (this.builtFor !== today) {
      this.entities = buildSampleData(today);
      this.builtFor = today;
    }
    const rows = this.entities[entity];
    if (!rows) throw new NotFoundException(`No sample data for "${entity}".`);
    return rows;
  }

  override get serviceLayerVersion(): 1 | 2 { return 2; }
  override async ensureSession(): Promise<void> { /* nothing to sign in to */ }
  override sessionStatus() { return { authenticated: true }; }
  override async onModuleDestroy() { /* no session to close */ }

  override async get<T>(path: string, params?: Record<string, string | number>): Promise<T> {
    return { value: queryRows(this.rows(path.replace(/^\//, '')), params) } as T;
  }

  override async getPaged<T>(entity: string, params: Record<string, string | number>): Promise<PagedResult<T>> {
    return { items: queryRows(this.rows(entity), params) as T[], pagesRead: 1, truncated: false };
  }
}
