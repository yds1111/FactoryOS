import { Body, Controller, Get, Module, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { AuthRequest, Require, SessionOnly } from '../iam/policy';
import { InventoryModule } from '../inventory/inventory.module';
import { TrainingService, trainingPermissions as p } from './training.service';

@Controller('training')
@SessionOnly()
class TrainingController {
  constructor(private readonly training: TrainingService) {}

  @Get('options')
  options(@Req() req: AuthRequest, @Query() query: unknown) { return this.training.options(req, query); }

  @Get('sessions')
  sessions(@Req() req: AuthRequest, @Query() query: unknown) { return this.training.sessions(req, query); }

  @Get('sessions/:id')
  detail(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Query() query: unknown) { return this.training.detail(req, id, query); }

  @Post('qualifications') @Require(p.manage)
  qualification(@Req() req: AuthRequest, @Body() body: unknown) { return this.training.qualification(req, body); }

  @Post('courses') @Require(p.manage)
  course(@Req() req: AuthRequest, @Body() body: unknown) { return this.training.course(req, body); }

  @Post('sessions') @Require(p.manage)
  session(@Req() req: AuthRequest, @Body() body: unknown) { return this.training.session(req, body); }

  @Post('sessions/:id/enroll') @Require(p.manage)
  enroll(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.training.enroll(req, id, body); }

  @Post('sessions/:id/close') @Require(p.manage)
  close(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.training.close(req, id, body); }

  @Post('participants/:id/attendance') @Require(p.manage)
  attendance(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.training.attendance(req, id, body); }

  @Post('participants/:id/assess') @Require(p.assess)
  assess(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.training.assess(req, id, body); }

  @Post('participants/:id/certify') @Require(p.certify)
  certify(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.training.certify(req, id, body); }

  @Post('certificates/:id/revoke') @Require(p.certify)
  revoke(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.training.revoke(req, id, body); }
}

@Module({ imports: [InventoryModule], controllers: [TrainingController], providers: [TrainingService] })
export class TrainingModule {}
