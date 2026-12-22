import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SapModule } from '../sap/sap.module';
import { AuditService } from '../audit/audit.service';
import { PurchaseController } from './purchase.controller';
import { PurchaseService } from './purchase.service';
@Module({ imports: [AuthModule, SapModule], controllers: [PurchaseController], providers: [PurchaseService, AuditService], exports: [PurchaseService] })
export class PurchaseModule {}
 