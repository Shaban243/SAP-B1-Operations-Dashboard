import { BadRequestException, Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { DevAuthGuard } from '../auth/dev-auth.guard';
import { requireRole } from '../auth/roles';
import { AuditService } from '../audit/audit.service';
import { ListQueryDto } from '../sales/dto/list-query.dto';
import { PurchaseOrderQueryDto } from './dto/purchase-order-query.dto';
import { PurchaseService } from './purchase.service';
 
/** Read-only purchasing endpoints: GET /api/purchase/orders and GET /api/purchase/grpo/open. */
@Controller('purchase') @UseGuards(DevAuthGuard)
export class PurchaseController {
  constructor(private readonly purchase: PurchaseService, private readonly audit: AuditService) {}
 
  @Get('orders') async orders(@Query() q: PurchaseOrderQueryDto, @Req() req: Request) {
    requireRole((req as any).user.role, ['MANAGEMENT', 'FINANCE', 'INVENTORY']);
    try {
      const r = await this.purchase.purchaseOrders(q.from, q.to, q.top);
      this.audit.record((req as any).user.sub, 'purchase.orders', 'SUCCESS'); return r;
    } catch (e) {
      this.audit.record((req as any).user.sub, 'purchase.orders', 'FAILURE');
      if (e instanceof Error && e.message === 'from must be on or before to.') throw new BadRequestException(e.message);
      throw e;
    }
  }
 
  @Get('grpo/open') async openGrpos(@Query() q: ListQueryDto, @Req() req: Request) {
    requireRole((req as any).user.role, ['MANAGEMENT', 'FINANCE', 'INVENTORY']);
    try {
      const r = await this.purchase.openGrpos(q.top);
      this.audit.record((req as any).user.sub, 'purchase.grpo-open', 'SUCCESS'); return r;
    } catch (e) {
      this.audit.record((req as any).user.sub, 'purchase.grpo-open', 'FAILURE');
      throw e;
    }
  }
}
 