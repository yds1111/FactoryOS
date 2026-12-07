import { Body, Controller, Get, Module, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { AuthRequest, Require, SessionOnly } from '../iam/policy';
import { InventoryModule } from '../inventory/inventory.module';
import { equipmentPermissions as p } from './permissions';
import { EquipmentService } from './equipment.service';

@Controller('equipment')
@SessionOnly()
class EquipmentController {
  constructor(private readonly service: EquipmentService) {}
  @Get('options') @Require(p.read)
  options(@Req() req: AuthRequest) { return this.service.options(req); }

  @Get('machines') @Require(p.read)
  machines(@Req() req: AuthRequest, @Query() query: unknown) { return this.service.machines(req, query); }

  @Get('machines/:id') @Require(p.read)
  detail(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.service.detail(req, id); }

  @Get('downtime') @Require(p.read)
  downtime(@Req() req: AuthRequest, @Query() query: unknown) { return this.service.downtime(req, query); }

  @Post('centers') @Require(p.manage)
  center(@Req() req: AuthRequest, @Body() body: unknown) { return this.service.center(req, body); }

  @Post('machines') @Require(p.manage)
  machine(@Req() req: AuthRequest, @Body() body: unknown) { return this.service.machine(req, body); }

  @Post('machines/:id/edit') @Require(p.manage)
  edit(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.service.edit(req, id, body); }

  @Post('machines/:id/retire') @Require(p.manage)
  retire(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.service.retire(req, id, body); }

  @Post('machines/:id/inspect') @Require(p.inspect)
  inspect(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.service.inspect(req, id, body); }

  @Post('machines/:id/fault') @Require(p.inspect)
  fault(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.service.fault(req, id, body); }

  @Post('faults/:id/:action')
  transition(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('action') action: string, @Body() body: unknown) {
    return this.service.transition(req, id, action, body);
  }
}

@Module({ imports: [InventoryModule], controllers: [EquipmentController], providers: [EquipmentService] })
export class EquipmentModule {}
