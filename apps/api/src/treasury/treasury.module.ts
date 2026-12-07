import{Body,Controller,Get,Module,Param,ParseUUIDPipe,Post,Query,Req}from'@nestjs/common';import{AuthRequest,SessionOnly}from'../iam/policy';import{AccountingModule}from'../accounting/accounting.module';import{TreasuryService}from'./treasury.service';
@Controller('treasury') @SessionOnly()
export class TreasuryController{
 constructor(private readonly s:TreasuryService){}
 @Get('books') books(@Req()r:AuthRequest){return this.s.books(r);}
 @Get('books/:id/options') options(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string){return this.s.options(r,id);}
 @Post('books/:id/policies') policy(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.policy(r,id,b);}
 @Post('books/:id/invoices') invoice(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.invoice(r,id,b);}
 @Post('books/:id/candidates') candidate(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.candidate(r,id,b);}
 @Post('books/:id/recognitions') recognition(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.recognize(r,id,b);}
 @Post('trade/:side/:id/:action') tradeAction(@Req()r:AuthRequest,@Param('side')side:string,@Param('id',ParseUUIDPipe)id:string,@Param('action')a:string,@Body()b:unknown){return this.s.tradeAction(r,side,id,a,b);}
 @Post('books/:id/accounts') account(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.account(r,id,b);}
 @Post('books/:id/payments') payment(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.payment(r,id,b);}
 @Post('payments/:id/:action') paymentAction(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Param('action')a:string,@Body()b:unknown){return this.s.paymentAction(r,id,a,b);}
 @Post('books/:id/allocations') allocate(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.allocate(r,id,b);}
 @Post('allocations/:id/reverse') reverse(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.reverseAllocation(r,id,b);}
 @Post('books/:id/statements') statement(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.import(r,id,b);}
 @Post('books/:id/reconciliations') reconcile(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.reconcile(r,id,b);}
 @Post('books/:id/differences') difference(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.difference(r,id,b);}
 @Post('differences/:id/resolve') resolve(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.resolve(r,id,b);}
 @Get('books/:id/list/:kind') list(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Param('kind')k:string,@Query()q:unknown){return this.s.list(r,id,k,q);}
 @Get('books/:id/dashboard') dashboard(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Query()q:unknown){return this.s.dashboard(r,id,q);}
 @Post('books/:id/export') export(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()q:unknown){return this.s.dashboard(r,id,q,true);}
 @Get('detail/:kind/:id') detail(@Req()r:AuthRequest,@Param('kind')k:string,@Param('id',ParseUUIDPipe)id:string){return this.s.detail(r,k,id);}
}
@Module({imports:[AccountingModule],controllers:[TreasuryController],providers:[TreasuryService]}) export class TreasuryModule{}
