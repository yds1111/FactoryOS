import{Body,Controller,Get,Module,Param,ParseUUIDPipe,Post,Query,Req}from'@nestjs/common';
import{AuthRequest,SessionOnly}from'../iam/policy';
import{DatabaseModule}from'../database.module';
import{AccountingService}from'./accounting.service';
@Controller('accounting') @SessionOnly()
export class AccountingController{
 constructor(private readonly s:AccountingService){}
 @Get('books') books(@Req()r:AuthRequest){return this.s.books(r);}
 @Post('books') book(@Req()r:AuthRequest,@Body()b:unknown){return this.s.createBook(r,b);}
 @Get('books/:id/options') options(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string){return this.s.options(r,id);}
 @Post('books/:id/accounts') account(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.account(r,id,b);}
 @Post('accounts/:id/disable') disable(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.disableAccount(r,id,b);}
 @Post('books/:id/periods') period(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.period(r,id,b);}
 @Post('periods/:id/lock') lock(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.lock(r,id,b);}
 @Get('books/:id/journals') list(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Query()q:unknown){return this.s.list(r,id,q);}
 @Post('books/:id/journals') create(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.create(r,id,b);}
 @Get('journals/:id') detail(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string){return this.s.detail(r,id);}
 @Post('journals/:id/edit') edit(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.edit(r,id,b);}
 @Post('journals/:id/actions/:action') action(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Param('action')a:string,@Body()b:unknown){return this.s.action(r,id,a,b);}
 @Post('journals/:id/reverse') reverse(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.reverse(r,id,b);}
 @Post('books/:id/rules') rule(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.rule(r,id,b);}
 @Post('books/:id/events') event(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.event(r,id,b);}
 @Post('events/:id/candidate') candidate(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.candidate(r,id,b);}
 @Get('books/:id/report') report(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Query()q:unknown){return this.s.report(r,id,q);}
 @Post('books/:id/export') export(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.report(r,id,b,true);}
}
@Module({imports:[DatabaseModule],controllers:[AccountingController],providers:[AccountingService],exports:[AccountingService]})
export class AccountingModule{}
