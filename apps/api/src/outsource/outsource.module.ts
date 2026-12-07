import{Body,Controller,Get,Module,Param,ParseUUIDPipe,Patch,Post,Query,Req}from'@nestjs/common';
import{AuthRequest,Require,SessionOnly}from'../iam/policy';
import{InventoryModule}from'../inventory/inventory.module';
import{OutsourceService}from'./outsource.service';
@Controller('outsource') @SessionOnly()
export class OutsourceController{
 constructor(private readonly service:OutsourceService){}
 @Get('options') @Require('outsource.read') options(@Req()r:AuthRequest){return this.service.options(r);}
 @Get('orders') @Require('outsource.read') list(@Req()r:AuthRequest,@Query()q:unknown){return this.service.list(r,q);}
 @Get('orders/:id') @Require('outsource.read') detail(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string){return this.service.detail(r,id);}
 @Post('orders') @Require('outsource.write') create(@Req()r:AuthRequest,@Body()b:unknown){return this.service.create(r,b);}
 @Patch('orders/:id') @Require('outsource.write') edit(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.service.create(r,b,id);}
 @Post('orders/:id/:action') orderAction(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Param('action')a:string,@Body()b:unknown){return this.service.orderAction(r,id,a,b);}
 @Post('issues') @Require('outsource.issue') issue(@Req()r:AuthRequest,@Body()b:unknown){return this.service.issue(r,b);}
 @Post('issues/:id/:action') issueAction(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Param('action')a:string,@Body()b:unknown){return this.service.issueAction(r,id,a,b);}
 @Post('receipts') @Require('outsource.inspect') receipt(@Req()r:AuthRequest,@Body()b:unknown){return this.service.receipt(r,b);}
 @Post('receipts/:id/:action') receiptAction(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Param('action')a:string,@Body()b:unknown){return this.service.receiptAction(r,id,a,b);}
 @Post('reports') @Require('outsource.write') report(@Req()r:AuthRequest,@Body()b:unknown){return this.service.report(r,b);}
 @Post('reports/:id/approve') @Require('outsource.approve') reportApprove(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.service.reportApprove(r,id,b);}
 @Post('delivery-links') @Require('outsource.link') link(@Req()r:AuthRequest,@Body()b:unknown){return this.service.link(r,b);}
 @Get('receipts/:id/delivery-options') @Require('outsource.link') linkOptions(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string){return this.service.linkOptions(r,id);}
}
@Module({imports:[InventoryModule],controllers:[OutsourceController],providers:[OutsourceService]})
export class OutsourceModule{}
