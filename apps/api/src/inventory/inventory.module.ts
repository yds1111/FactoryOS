import { Body, Controller, Get, Module, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { AuthRequest, Require } from '../iam/policy';
import { DatabaseModule } from '../database.module';
import { InventoryService } from './inventory.service';
import { InventoryWorkflowService } from './workflow.service';
import { InventoryCountService } from './count.service';
const kindSchema = z.enum(['warehouses','locations']);
@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}
  @Get('options') @Require('inventory.read')
  options(@Req() req: AuthRequest) { return this.inventory.options(req); }
  @Get(':kind') @Require('inventory.read')
  list(@Req() req: AuthRequest, @Param('kind') kind: string, @Query() query: unknown) { return this.inventory.list(req, kindSchema.parse(kind), query); }
  @Get(':kind/:id') @Require('inventory.read')
  get(@Req() req: AuthRequest, @Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string) { return this.inventory.get(req, kindSchema.parse(kind), id); }
  @Post(':kind') @Require('inventory.write')
  create(@Req() req: AuthRequest, @Param('kind') kind: string, @Body() body: unknown) { return this.inventory.save(req, kindSchema.parse(kind), body); }
  @Patch(':kind/:id') @Require('inventory.write')
  update(@Req() req: AuthRequest, @Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.inventory.save(req, kindSchema.parse(kind), body, id); }
}
@Controller('inventory/workflow')
export class InventoryWorkflowController {
  constructor(private readonly stock: InventoryWorkflowService) {}
  @Get('options') @Require('inventory.read') options(@Req() req:AuthRequest,@Query() q:unknown){return this.stock.options(req,q);}
  @Get('documents') @Require('inventory.read') list(@Req() req:AuthRequest,@Query() q:unknown){return this.stock.list(req,q);}
  @Get('documents/:id') @Require('inventory.read') get(@Req() req:AuthRequest,@Param('id',ParseUUIDPipe) id:string){return this.stock.get(req,id);}
  @Post('documents') @Require('inventory.document.write') create(@Req() req:AuthRequest,@Body() body:unknown){return this.stock.save(req,body);}
  @Patch('documents/:id') @Require('inventory.document.write') edit(@Req() req:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() body:unknown){return this.stock.save(req,body,id);}
  @Post('documents/:id/actions/:action') @Require('session') action(@Req() req:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Param('action') action:string,@Body() body:unknown){return this.stock.transition(req,id,z.enum(['submit','approve','return','post','cancel']).parse(action),body);}
  @Post('documents/:id/reverse') @Require('inventory.reverse') reverse(@Req() req:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() body:unknown){return this.stock.reverse(req,id,body);}
  @Get('stock') @Require('inventory.read') stockList(@Req() req:AuthRequest,@Query() q:unknown){return this.stock.stock(req,q);}
  @Post('lots') @Require('inventory.document.write') lot(@Req() req:AuthRequest,@Body() body:unknown){return this.stock.createLot(req,body);}
  @Post('periods') @Require('inventory.approve') period(@Req() req:AuthRequest,@Body() body:unknown){return this.stock.openPeriod(req,body);}
  @Get('reservations') @Require('inventory.read') reservations(@Req() req:AuthRequest){return this.stock.reservations(req);}
  @Post('reservations') @Require('inventory.reserve') reserve(@Req() req:AuthRequest,@Body() body:unknown){return this.stock.reserve(req,body);}
  @Post('reservations/:id/release') @Require('inventory.reserve') release(@Req() req:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() body:unknown){return this.stock.release(req,id,body);}
}
@Controller('inventory/control')
export class InventoryCountController {
 constructor(private readonly counts:InventoryCountService){}
 @Get('counts') @Require('inventory.read') list(@Req() r:AuthRequest,@Query() q:unknown){return this.counts.list(r,q);}
 @Get('counts/:id') @Require('inventory.read') get(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string){return this.counts.get(r,id);}
 @Post('counts') @Require('inventory.count') create(@Req() r:AuthRequest,@Body() b:unknown){return this.counts.create(r,b);}
 @Patch('counts/:id') @Require('inventory.count') edit(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() b:unknown){return this.counts.edit(r,id,b);}
 @Post('counts/:id/:action') @Require('session') action(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Param('action') action:string,@Body() b:unknown){return this.counts.action(r,id,action,b);}
 @Get('ledger') @Require('inventory.read') ledger(@Req() r:AuthRequest,@Query() q:unknown){return this.counts.ledger(r,q);}
 @Get('export') @Require('inventory.export') export(@Req() r:AuthRequest,@Query() q:unknown){return this.counts.ledger(r,q,true);}
 @Get('reconcile') @Require('inventory.reconcile') reconcile(@Req() r:AuthRequest){return this.counts.reconcile(r);}
 @Get('safety') @Require('inventory.read') safety(@Req() r:AuthRequest){return this.counts.safety(r);}
 @Post('safety') @Require('inventory.safety') saveSafety(@Req() r:AuthRequest,@Body() b:unknown){return this.counts.saveSafety(r,b);}
 @Get('inbox') @Require('inventory.read') inbox(@Req() r:AuthRequest,@Query() q:unknown){return this.counts.inbox(r,q);}
 @Post('notices/:id/read') @Require('inventory.read') read(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() b:unknown){return this.counts.acknowledge(r,id,b);}
}
@Module({ imports: [DatabaseModule], controllers: [InventoryCountController,InventoryWorkflowController, InventoryController], providers: [InventoryService,InventoryWorkflowService,InventoryCountService], exports: [InventoryService] })
export class InventoryModule {}
