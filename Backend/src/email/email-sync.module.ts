import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SalesModule } from '../sales/sales.module';
import { AuditService } from '../audit/audit.service';
import { CustomerReportService } from './customer-report.service';
import { EmailSyncController } from './email-sync.controller';
import { EmailSyncService } from './email-sync.service';

@Module({
  imports: [AuthModule, SalesModule],
  controllers: [EmailSyncController],
  providers: [CustomerReportService, EmailSyncService, AuditService],
})
export class EmailSyncModule {}
