import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env.validation';
import { AuthModule } from './auth/auth.module';
import { SapModule } from './sap/sap.module';
import { SalesModule } from './sales/sales.module';
import { InventoryModule } from './inventory/inventory.module';
import { VendorsModule } from './vendors/vendors.module';
import { PurchaseModule } from './purchase/purchase.module';
import { ProductionModule } from './production/production.module';
import { AiModule } from './ai/ai.module';
import { EmailSyncModule } from './email/email-sync.module';
import { HealthController } from './health.controller';
import { AuditService } from './audit/audit.service';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateEnv }),
    AuthModule, SapModule, SalesModule, InventoryModule, VendorsModule, PurchaseModule, ProductionModule, AiModule, EmailSyncModule,
  ],
  controllers: [HealthController],
  providers: [AuditService],
})
export class AppModule {}