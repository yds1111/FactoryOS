import { Controller, Get, Module, ServiceUnavailableException } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import type { HealthResponse } from '@factoryos/shared';
import { DatabaseService } from './database.service';
import { Public } from './iam/policy';
import { SecurityGuard } from './iam/security.guard';
import { ApiErrorFilter } from './iam/error.filter';
import { AuthController } from './iam/auth.controller';
import { AuthService } from './iam/auth.service';
import { OrgController } from './iam/org.controller';
import { OrgService } from './iam/org.service';
import { DatabaseModule } from './database.module';
import { MasterModule } from './master/master.module';
import { BusinessModule } from './business/business.module';
import { WorkplaceModule } from './workplace/workplace.module';
import { RecoveryController } from './iam/recovery.controller';
import { RecoveryService } from './iam/recovery.service';
import { PlmModule } from './plm/plm.module';
export { DatabaseService } from './database.service';

@Controller()
export class HealthController {
  constructor(private readonly database: DatabaseService) {}

  @Get('health') @Public()
  health(): HealthResponse {
    return { status: 'ok', service: 'factoryos-api' };
  }

  @Get('health/ready') @Public()
  async ready() {
    try {
      await this.database.$queryRaw`SELECT 1`;
      return { status: 'ok', database: 'connected' };
    } catch {
      throw new ServiceUnavailableException({ status: 'unavailable', database: 'disconnected' });
    }
  }
}

@Module({
  imports: [DatabaseModule, MasterModule, BusinessModule, WorkplaceModule, PlmModule],
  controllers: [HealthController, AuthController, OrgController, RecoveryController],
  providers: [AuthService, OrgService, RecoveryService,
    { provide: APP_GUARD, useClass: SecurityGuard }, { provide: APP_FILTER, useClass: ApiErrorFilter }],
})
export class AppModule {}
