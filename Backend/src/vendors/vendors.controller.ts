import { BadRequestException, Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { DevAuthGuard } from '../auth/dev-auth.guard';
import { requireRole } from '../auth/roles';
import { AuditService } from '../audit/audit.service';
import { ListQueryDto } from '../sales/dto/list-query.dto';
import { PurchaseInvoiceQueryDto } from './dto/purchase-invoice-query.dto';
import { VendorsService } from './vendors.service';
 
/** Read-only vendor (supplier) endpoints: GET /api/vendors and GET /api/vendors/purchase-invoices. */
@Controller('vendors') @UseGuards(DevAuthGuard)
export class VendorsController {
  constructor(private readonly vendors: VendorsService, private readonly audit: AuditService) {}
 
  @Get() async list(@Query() q: ListQueryDto, @Req() req: Request) {
    requireRole((req as any).user.role, ['MANAGEMENT', 'FINANCE', 'INVENTORY']);
    try { const r = await this.vendors.vendors(q.top); this.audit.record((req as any).user.sub, 'vendors.list', 'SUCCESS'); return r; }
    catch (e) { this.audit.record((req as any).user.sub, 'vendors.list', 'FAILURE'); throw e; }
  }
 
  @Get('purchase-invoices') async purchaseInvoices(@Query() q: PurchaseInvoiceQueryDto, @Req() req: Request) {
    requireRole((req as any).user.role, ['MANAGEMENT', 'FINANCE', 'INVENTORY']);
    try {
      const r = await this.vendors.purchaseInvoices(q.from, q.to, q.top);
      this.audit.record((req as any).user.sub, 'vendors.purchase-invoices', 'SUCCESS'); return r;
    } catch (e) {
      this.audit.record((req as any).user.sub, 'vendors.purchase-invoices', 'FAILURE');
      if (e instanceof Error && e.message === 'from must be on or before to.') throw new BadRequestException(e.message);
      throw e;
    }
  }
}
 