import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SapModule } from '../sap/sap.module';
import { SalesController } from './sales.controller';
import { SalesService } from './sales.service';
import { AuditService } from '../audit/audit.service';
@Module({ imports: [AuthModule, SapModule], controllers: [SalesController], providers: [SalesService, AuditService], exports: [SalesService] })
export class SalesModule {}