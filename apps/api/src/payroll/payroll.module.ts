import{Body,Controller,Get,Module,Param,ParseUUIDPipe,Post,Query,Req}from'@nestjs/common';
import{AuthRequest,Require,SessionOnly}from'../iam/policy';
import{InventoryModule}from'../inventory/inventory.module';
import{PayrollService}from'./payroll.service';
@Controller('payroll') @SessionOnly()
export class PayrollController{
 constructor(private readonly s:PayrollService){}
 @Get('options') @Require('payroll.read') options(@Req()r:AuthRequest){return this.s.options(r);}
 @Get('runs') @Require('payroll.read') list(@Req()r:AuthRequest,@Query()q:unknown){return this.s.list(r,q);}
 @Get('runs/:id') @Require('payroll.read') detail(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string){return this.s.detail(r,id);}
 @Post('periods') @Require('payroll.rule.write') period(@Req()r:AuthRequest,@Body()b:unknown){return this.s.period(r,b);}
 @Post('rules') @Require('payroll.rule.write') rule(@Req()r:AuthRequest,@Body()b:unknown){return this.s.rule(r,b);}
 @Post('runs') @Require('payroll.write') create(@Req()r:AuthRequest,@Body()b:unknown){return this.s.create(r,b);}
 @Post('runs/:id/lines') @Require('payroll.write') line(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.line(r,id,b);}
 @Post('runs/:id/components') @Require('payroll.write') component(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.component(r,id,b);}
 @Post('runs/:id/calculate') @Require('payroll.write') calculate(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.calculate(r,id,b);}
 @Post('runs/:id/actions/:action') action(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Param('action')a:string,@Body()b:unknown){return this.s.action(r,id,a,b);}
 @Get('self') @Require('payroll.self') self(@Req()r:AuthRequest){return this.s.self(r);}
 @Post('runs/:id/export') @Require('payroll.export') export(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string){return this.s.export(r,id);}
}
@Module({imports:[InventoryModule],controllers:[PayrollController],providers:[PayrollService]})
export class PayrollModule{}
