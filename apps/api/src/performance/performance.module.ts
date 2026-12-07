import { Body, Controller, Get, Module, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { AuthRequest, Require, SessionOnly } from '../iam/policy';
import { InventoryModule } from '../inventory/inventory.module';
import { PerformanceService, performancePermissions as p } from './performance.service';

@Controller('performance')
@SessionOnly()
class PerformanceController {
  constructor(private readonly service: PerformanceService) {}

  @Get('options')
  options(@Req() req: AuthRequest, @Query() query: unknown) { return this.service.options(req, query); }

  @Get('reviews')
  reviews(@Req() req: AuthRequest, @Query() query: unknown) { return this.service.reviews(req, query); }

  @Get('reviews/:id')
  detail(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.service.detail(req, id); }

  @Post('templates') @Require(p.manage)
  template(@Req() req: AuthRequest, @Body() body: unknown) { return this.service.createTemplate(req, body); }

  @Post('templates/:id/approve') @Require(p.approve)
  approve(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.service.approveTemplate(req, id, body); }

  @Post('cycles') @Require(p.manage)
  cycle(@Req() req: AuthRequest, @Body() body: unknown) { return this.service.createCycle(req, body); }

  @Post('cycles/:id/extend') @Require(p.manage)
  extend(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.service.extendCycle(req, id, body); }

  @Post('cycles/:id/close') @Require(p.manage)
  close(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.service.closeCycle(req, id, body); }

  @Post('reviews') @Require(p.manage)
  create(@Req() req: AuthRequest, @Body() body: unknown) { return this.service.createReview(req, body); }

  @Post('reviews/:id/self') @Require(p.self)
  submitSelf(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.service.submit(req, id, body, 'SELF'); }

  @Post('reviews/:id/evaluate') @Require(p.evaluate)
  evaluate(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.service.submit(req, id, body, 'SUPERVISOR'); }

  @Post('reviews/:id/publish') @Require(p.evaluate)
  publish(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.service.publish(req, id, body); }

  @Post('reviews/:id/evidence')
  evidence(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.service.evidence(req, id, body); }

  @Post('reviews/:id/appeal') @Require(p.self)
  appeal(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.service.appeal(req, id, body); }

  @Post('appeals/:id/resolve') @Require(p.appeal)
  resolve(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.service.resolve(req, id, body); }
}

@Module({ imports: [InventoryModule], controllers: [PerformanceController], providers: [PerformanceService] })
export class PerformanceModule {}
