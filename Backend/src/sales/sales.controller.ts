import { Controller, Get, Query, UseGuards, Req } from '@nestjs/common';
import { Request } from 'express';
import { DevAuthGuard } from '../auth/dev-auth.guard';
import { requireRole } from '../auth/roles';
import { AuditService } from '../audit/audit.service';
import { SalesService } from './sales.service';
import { DateRangeDto } from './dto/date-range.dto';
import { ListQueryDto } from './dto/list-query.dto';

@Controller('sales') @UseGuards(DevAuthGuard)
export class SalesController {
  constructor(private readonly sales: SalesService, private readonly audit: AuditService) {}
  @Get('customers') async customers(@Query() q: ListQueryDto, @Req() req: Request) {
    requireRole((req as any).user.role, ['MANAGEMENT', 'SALES']);
    try { const r = await this.sales.customers(q.top); this.audit.record((req as any).user.sub, 'sales.customers', 'SUCCESS'); return r; }
    catch (e) { this.audit.record((req as any).user.sub, 'sales.customers', 'FAILURE'); throw e; }
  }
  @Get('invoices') async invoices(@Query() q: DateRangeDto & ListQueryDto, @Req() req: Request) {
    requireRole((req as any).user.role, ['MANAGEMENT', 'SALES', 'FINANCE']);
    const r = await this.sales.invoices(q.from, q.to, Number((q as any).top ?? 100));
    this.audit.record((req as any).user.sub, 'sales.invoices', 'SUCCESS'); return r;
  }
  @Get('customer-summary') async summary(@Query() q: DateRangeDto, @Req() req: Request) {
    requireRole((req as any).user.role, ['MANAGEMENT', 'SALES', 'FINANCE']);
    const r = await this.sales.customerSummary(q.from, q.to);
    this.audit.record((req as any).user.sub, 'sales.customer-summary', 'SUCCESS'); return r;
  }
}