import {Body,Controller,Get,Module,Param,ParseUUIDPipe,Patch,Post,Query,Req} from '@nestjs/common';
import {AuthRequest,Require,SessionOnly} from '../iam/policy';
import {InventoryModule} from '../inventory/inventory.module';
import {ProductionService} from './production.service';
@Controller('production') @SessionOnly()
export class ProductionController{
 constructor(private readonly service:ProductionService){}
 @Get('options') @Require('production.read') options(@Req() r:AuthRequest){return this.service.options(r);}
 @Get('routes') @Require('production.read') routes(@Req() r:AuthRequest,@Query() q:unknown){return this.service.routes(r,q);}
 @Post('routes') @Require('production.routing.write') create(@Req() r:AuthRequest,@Body() b:unknown){return this.service.createRoute(r,b);}
 @Post('routes/:id/approve') @Require('production.routing.approve') approve(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() b:unknown){return this.service.approveRoute(r,id,b);}
 @Post('works/:id/release') @Require('production.release') release(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() b:unknown){return this.service.release(r,id,b);}
 @Get('executions') @Require('production.read') executions(@Req() r:AuthRequest,@Query() q:unknown){return this.service.executions(r,q);}
 @Get('executions/:id') @Require('production.read') execution(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string){return this.service.getExecution(r,id);}
 @Post('operations/:id/:action') operation(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Param('action') a:string,@Body() b:unknown){return this.service.operationAction(r,id,a,b);}
 @Get('reports') @Require('production.read') reports(@Req() r:AuthRequest,@Query() q:unknown){return this.service.reportList(r,q);}
 @Get('reports/:id') @Require('production.read') report(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string){return this.service.getReport(r,id);}
 @Post('reports') @Require('production.report') save(@Req() r:AuthRequest,@Body() b:unknown){return this.service.saveReport(r,b);}
 @Patch('reports/:id') @Require('production.report') edit(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() b:unknown){return this.service.saveReport(r,b,id);}
 @Post('reports/:id/submit') @Require('production.report') submit(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() b:unknown){return this.service.submitReport(r,id,b);}
 @Post('reports/:id/review') @Require('production.review') review(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() b:unknown){return this.service.reviewReport(r,id,b);}
 @Get('materials') @Require('production.read') materials(@Req() r:AuthRequest,@Query() q:unknown){return this.service.materials(r,q);}
 @Post('materials') @Require('production.material.write') material(@Req() r:AuthRequest,@Body() b:unknown){return this.service.material(r,b);}
 @Post('materials/:id/:action') materialAction(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Param('action') a:string,@Body() b:unknown){return this.service.materialAction(r,id,a,b);}
 @Get('receipts') @Require('production.read') receipts(@Req() r:AuthRequest,@Query() q:unknown){return this.service.receipts(r,q);}
 @Post('receipts') @Require('production.receipt.write') receipt(@Req() r:AuthRequest,@Body() b:unknown){return this.service.createReceipt(r,b);}
 @Post('receipts/:id/:action') receiptAction(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Param('action') a:string,@Body() b:unknown){return this.service.receiptAction(r,id,a,b);}
 @Post('inspections') @Require('production.inspect') inspect(@Req() r:AuthRequest,@Body() b:unknown){return this.service.inspect(r,b);}
 @Post('inspections/:id/:action') inspectionAction(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Param('action') a:string,@Body() b:unknown){return this.service.inspectionAction(r,id,a,b);}
}
@Module({imports:[InventoryModule],controllers:[ProductionController],providers:[ProductionService]})
export class ProductionModule{}
