import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { usesSampleData } from './sap/sample/sample-mode';
import { SapClientService } from './sap/sap-client.service';
@Controller('health')
export class HealthController {
  constructor(private readonly sap: SapClientService, private readonly config: ConfigService) {}
  @Get() health() { return { status: 'ok', sampleData: usesSampleData(this.config), sapSession: this.sap.sessionStatus(), timestamp: new Date().toISOString() }; }
}