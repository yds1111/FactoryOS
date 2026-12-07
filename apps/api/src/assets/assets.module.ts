import { Body, Controller, Get, Module, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module';
import { AuthRequest, Require, SessionOnly } from '../iam/policy';
import { AssetsService, assetPermissions as p } from './assets.service';

@Controller('assets')
@SessionOnly()
class AssetsController {
  constructor(private readonly service: AssetsService) {}
  @Get('options') @Require(p.read)
  options(@Req() req: AuthRequest) { return this.service.options(req); }

  @Get('cards') @Require(p.read)
  cards(@Req() req: AuthRequest, @Query() query: unknown) { return this.service.cards(req, query); }

  @Get('cards/:id') @Require(p.read)
  detail(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.service.detail(req, id); }

  @Post('rules') @Require(p.write)
  rule(@Req() req: AuthRequest, @Body() body: unknown) { return this.service.rule(req, body); }

  @Post('cards') @Require(p.write)
  card(@Req() req: AuthRequest, @Body() body: unknown) { return this.service.card(req, body); }

  @Post('cards/:id/actions/:kind')
  action(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('kind') kind: string, @Body() body: unknown) {
    return this.service.action(req, id, kind, body);
  }

  @Post('cards/:id/depreciate') @Require(p.write)
  depreciate(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.service.depreciate(req, id, body);
  }

  @Post('depreciation/:id/review') @Require(p.review)
  review(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.service.review(req, id, body);
  }
}

@Module({ imports: [InventoryModule], controllers: [AssetsController], providers: [AssetsService] })
export class AssetsModule {}
