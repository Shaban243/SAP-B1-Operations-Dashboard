import { Controller, Get, Query, UseGuards, Req } from '@nestjs/common';
import { Request } from 'express';
import { DevAuthGuard } from '../auth/dev-auth.guard';
import { requireRole } from '../auth/roles';
import { InventoryService } from './inventory.service';
import { ListQueryDto } from '../sales/dto/list-query.dto';
import { AuditService } from '../audit/audit.service';
@Controller('inventory') @UseGuards(DevAuthGuard)
export class InventoryController {
  constructor(private readonly inventory: InventoryService, private readonly audit: AuditService) {}
  @Get('balance') async balance(@Query() q: ListQueryDto, @Req() req: Request) {
    requireRole((req as any).user.role, ['MANAGEMENT', 'INVENTORY']);
    try { const r = await this.inventory.balance(q.top); this.audit.record((req as any).user.sub, 'inventory.balance', 'SUCCESS'); return r; }
    catch (e) { this.audit.record((req as any).user.sub, 'inventory.balance', 'FAILURE'); throw e; }
  }
  /** GET /api/inventory/in-stock: items with quantity on hand > 0, highest quantity first. */
  @Get('in-stock') async inStock(@Query() q: ListQueryDto, @Req() req: Request) {
    requireRole((req as any).user.role, ['MANAGEMENT', 'INVENTORY']);
    try { const r = await this.inventory.inStock(q.top); this.audit.record((req as any).user.sub, 'inventory.in-stock', 'SUCCESS'); return r; }
    catch (e) { this.audit.record((req as any).user.sub, 'inventory.in-stock', 'FAILURE'); throw e; }
  }
  /** GET /api/inventory/low-stock: items at or below their SAP minimum inventory level. */
  @Get('low-stock') async lowStock(@Query() q: ListQueryDto, @Req() req: Request) {
    requireRole((req as any).user.role, ['MANAGEMENT', 'INVENTORY']);
    try { const r = await this.inventory.lowStock(q.top); this.audit.record((req as any).user.sub, 'inventory.low-stock', 'SUCCESS'); return r; }
    catch (e) { this.audit.record((req as any).user.sub, 'inventory.low-stock', 'FAILURE'); throw e; }
  }
}
 