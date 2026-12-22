import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SapModule } from '../sap/sap.module';
import { SalesModule } from '../sales/sales.module';
import { InventoryModule } from '../inventory/inventory.module';
import { VendorsModule } from '../vendors/vendors.module';
import { PurchaseModule } from '../purchase/purchase.module';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { SapSearchService } from './sap-search.service';
import { AuditService } from '../audit/audit.service';

@Module({
  imports: [AuthModule, SapModule, SalesModule, InventoryModule, VendorsModule, PurchaseModule],
  controllers: [AiController],
  providers: [AiService, SapSearchService, AuditService],
})
export class AiModule {}
