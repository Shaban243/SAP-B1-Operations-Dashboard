import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SapClientService } from './sap-client.service';
import { SapController } from './sap.controller';
import { AuthModule } from '../auth/auth.module';
import { SampleSapClientService } from './sample/sample-sap-client.service';
import { usesSampleData } from './sample/sample-mode';

@Module({
  imports: [AuthModule],
  controllers: [SapController],
  providers: [{
    provide: SapClientService,
    inject: [ConfigService],
    useFactory: (config: ConfigService) => (usesSampleData(config) ? new SampleSapClientService(config) : new SapClientService(config)),
  }],
  exports: [SapClientService],
})
export class SapModule {}
