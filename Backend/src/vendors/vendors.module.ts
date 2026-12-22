import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SapModule } from '../sap/sap.module';
import { AuditService } from '../audit/audit.service';
import { VendorsController } from './vendors.controller';
import { VendorsService } from './vendors.service';
@Module({ imports: [AuthModule, SapModule], controllers: [VendorsController], providers: [VendorsService, AuditService], exports: [VendorsService] })
export class VendorsModule {}
 