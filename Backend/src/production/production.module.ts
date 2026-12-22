import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SapModule } from '../sap/sap.module';
import { AuditService } from '../audit/audit.service';
import { ProductionController } from './production.controller';
import { ProductionService } from './production.service';
@Module({ imports: [AuthModule, SapModule], controllers: [ProductionController], providers: [ProductionService, AuditService], exports: [ProductionService] })
export class ProductionModule {}
