import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SapModule } from '../sap/sap.module';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';
import { AuditService } from '../audit/audit.service';
@Module({ imports: [AuthModule, SapModule], controllers: [InventoryController], providers: [InventoryService, AuditService], exports: [InventoryService] })
export class InventoryModule {}