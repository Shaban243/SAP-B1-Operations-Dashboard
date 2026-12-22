import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
@Injectable()
export class AuditService {
  private readonly logger = new Logger('Audit');
  record(actor: string, action: string, outcome: 'SUCCESS' | 'FAILURE', correlationId = randomUUID()) {
    // Deliberately excludes payloads, SAP cookies, credentials and financial row data.
    this.logger.log(JSON.stringify({ actor, action, outcome, correlationId, at: new Date().toISOString() }));
  }
}