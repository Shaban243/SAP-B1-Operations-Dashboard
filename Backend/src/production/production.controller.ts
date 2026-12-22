import { BadRequestException, Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { DevAuthGuard } from '../auth/dev-auth.guard';
import { requireRole } from '../auth/roles';
import { AuditService } from '../audit/audit.service';
import { ListQueryDto } from '../sales/dto/list-query.dto';
import { ProductionOrderQueryDto } from './dto/production-order-query.dto';
import { ProductionService } from './production.service';

/** Read-only production endpoints: GET /api/production/orders and GET /api/production/orders/open. */
@Controller('production') @UseGuards(DevAuthGuard)
export class ProductionController {
  constructor(private readonly production: ProductionService, private readonly audit: AuditService) {}

  @Get('orders') async orders(@Query() q: ProductionOrderQueryDto, @Req() req: Request) {
    requireRole((req as any).user.role, ['MANAGEMENT', 'FINANCE', 'INVENTORY']);
    try {
      const r = await this.production.orders(q.from, q.to, q.top);
      this.audit.record((req as any).user.sub, 'production.orders', 'SUCCESS'); return r;
    } catch (e) {
      this.audit.record((req as any).user.sub, 'production.orders', 'FAILURE');
      if (e instanceof Error && e.message === 'from must be on or before to.') throw new BadRequestException(e.message);
      throw e;
    }
  }

  @Get('orders/open') async open(@Query() q: ListQueryDto, @Req() req: Request) {
    requireRole((req as any).user.role, ['MANAGEMENT', 'FINANCE', 'INVENTORY']);
    try {
      const r = await this.production.openOrders(q.top);
      this.audit.record((req as any).user.sub, 'production.orders-open', 'SUCCESS'); return r;
    } catch (e) {
      this.audit.record((req as any).user.sub, 'production.orders-open', 'FAILURE');
      throw e;
    }
  }
}
