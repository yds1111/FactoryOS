import{Body,Controller,Get,Module,Param,ParseUUIDPipe,Post,Query,Req}from'@nestjs/common';import{AuthRequest,SessionOnly}from'../iam/policy';import{AccountingModule}from'../accounting/accounting.module';import{CostingService}from'./costing.service';
@Controller('costing') @SessionOnly()
export class CostingController{
 constructor(private readonly s:CostingService){}
 @Get('dashboard-books') dashboardBooks(@Req()r:AuthRequest){return this.s.dashboardBooks(r);}
 @Get('books/:id/dashboard-options') dashboardOptions(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string){return this.s.dashboardOptions(r,id);}
 @Get('books') books(@Req()r:AuthRequest){return this.s.books(r);}
 @Get('books/:id/options') options(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string){return this.s.options(r,id);}
 @Post('books/:id/policies') policy(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.policy(r,id,b);}
 @Post('books/:id/valuations') valuation(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.valuate(r,id,b);}
 @Post('books/:id/objects') object(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.object(r,id,b);}
 @Post('books/:id/entries') entry(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.entry(r,id,b);}
 @Post('books/:id/allocations') allocate(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.allocate(r,id,b);}
 @Post('runs/:kind/:id/review') review(@Req()r:AuthRequest,@Param('kind')kind:string,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.review(r,kind,id,b);}
 @Post('books/:id/mappings') mapping(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.mapping(r,id,b);}
 @Post('books/:id/cash-tags') tag(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.cashTag(r,id,b);}
 @Get('books/:id/report') report(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Query()q:unknown){return this.s.report(r,id,q);}
 @Get('books/:id/dashboard') dashboard(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Query()q:unknown){return this.s.report(r,id,q,false,true);}
 @Post('books/:id/export') export(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.report(r,id,b,true);}
}
@Module({imports:[AccountingModule],controllers:[CostingController],providers:[CostingService]})export class CostingModule{}
