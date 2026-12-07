import { Body, Controller, Get, Module, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { AuthRequest, Require, SessionOnly } from '../iam/policy';
import { InventoryModule } from '../inventory/inventory.module';
import { RecruitmentService, recruitmentPermissions as permission } from './recruitment.service';

@Controller('recruitment')
@SessionOnly()
class RecruitmentController {
  constructor(private readonly service: RecruitmentService) {}

  @Get('options') @Require(permission.read)
  options(@Req() req: AuthRequest) { return this.service.options(req); }

  @Get('plans') @Require(permission.read)
  plans(@Req() req: AuthRequest, @Query() query: unknown) { return this.service.plans(req, query); }

  @Post('plans') @Require(permission.write)
  plan(@Req() req: AuthRequest, @Body() body: unknown) { return this.service.createPlan(req, body); }

  @Post('plans/:id/:action')
  planAction(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('action') action: string, @Body() body: unknown) {
    return this.service.planAction(req, id, action, body);
  }

  @Get('requests') @Require(permission.read)
  requests(@Req() req: AuthRequest, @Query() query: unknown) { return this.service.requests(req, query); }

  @Get('requests/:id') @Require(permission.read)
  requestDetail(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.service.requestDetail(req, id); }

  @Get('requests/:id/candidates') @Require(permission.read)
  candidates(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Query() query: unknown) {
    return this.service.candidates(req, id, query);
  }

  @Post('requests') @Require(permission.write)
  request(@Req() req: AuthRequest, @Body() body: unknown) { return this.service.createRequest(req, body); }

  @Post('requests/:id/:action')
  requestAction(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('action') action: string, @Body() body: unknown) {
    return this.service.requestAction(req, id, action, body);
  }

  @Get('candidates/:id') @Require(permission.read)
  candidateDetail(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.service.candidateDetail(req, id); }

  @Post('candidates') @Require(permission.write)
  candidate(@Req() req: AuthRequest, @Body() body: unknown) { return this.service.createCandidate(req, body); }

  @Post('candidates/:id/reject') @Require(permission.write)
  reject(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.service.reject(req, id, body); }

  @Get('candidates/:id/contact') @Require(permission.contactRead)
  contact(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.service.contact(req, id); }

  @Post('candidates/:id/contact') @Require(permission.contactWrite)
  saveContact(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.service.saveContact(req, id, body); }

  @Post('candidates/:id/interviews') @Require(permission.write)
  interview(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.service.interview(req, id, body); }

  @Post('candidates/:id/offers') @Require(permission.offerWrite)
  offer(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.service.createOffer(req, id, body); }

  @Get('offers/:id/compensation') @Require(permission.offerRead)
  compensation(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.service.compensation(req, id); }

  @Post('offers/:id/:action')
  offerAction(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('action') action: string, @Body() body: unknown) {
    return this.service.offerAction(req, id, action, body);
  }

  @Post('candidates/:id/hire') @Require(permission.hire)
  hire(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.service.hire(req, id, body); }
}

@Module({ imports: [InventoryModule], providers: [RecruitmentService], controllers: [RecruitmentController] })
export class RecruitmentModule {}
