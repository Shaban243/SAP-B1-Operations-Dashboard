import { Body, Controller, Get, Post, Put, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { DevAuthGuard } from '../auth/dev-auth.guard';
import { requireRole } from '../auth/roles';
import { AuditService } from '../audit/audit.service';
import { EmailSyncService } from './email-sync.service';
import { SendNowDto, UpdateEmailSettingsDto } from './email-sync.dto';

/** Email Sync: GET /api/email/status, PUT /api/email/settings, GET /api/email/preview, POST /api/email/send-now, POST /api/email/verify. */
@Controller('email') @UseGuards(DevAuthGuard)
export class EmailSyncController {
  constructor(private readonly email: EmailSyncService, private readonly audit: AuditService) {}

  private allow(req: Request) {
    requireRole((req as any).user.role, ['MANAGEMENT', 'SALES', 'FINANCE']);
  }

  @Get('status') status(@Req() req: Request) {
    this.allow(req);
    return this.email.status();
  }

  @Put('settings') async settings(@Body() body: UpdateEmailSettingsDto, @Req() req: Request) {
    this.allow(req);
    const r = await this.email.updateSettings(body);
    this.audit.record((req as any).user.sub, 'email.settings', 'SUCCESS');
    return r;
  }

  @Get('preview') preview(@Req() req: Request) {
    this.allow(req);
    return this.email.preview();
  }

  @Post('verify') verify(@Req() req: Request) {
    this.allow(req);
    return this.email.verify();
  }

  @Post('send-now') async sendNow(@Body() body: SendNowDto, @Req() req: Request) {
    this.allow(req);
    try {
      const r = await this.email.sendNow(body?.recipients);
      this.audit.record((req as any).user.sub, 'email.send-now', 'SUCCESS');
      return r;
    } catch (e) {
      this.audit.record((req as any).user.sub, 'email.send-now', 'FAILURE');
      throw e;
    }
  }
}
