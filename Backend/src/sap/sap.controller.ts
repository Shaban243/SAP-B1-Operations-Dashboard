import { Controller, Get, UseGuards } from '@nestjs/common';
import { DevAuthGuard } from '../auth/dev-auth.guard';
import { SapClientService } from './sap-client.service';

@Controller('sap')
@UseGuards(DevAuthGuard)
export class SapController {
  constructor(private readonly sap: SapClientService) {}

  @Get('session-status')
  async sessionStatus() {
    await this.sap.ensureSession();
    return { authenticated: true };
  }
}
