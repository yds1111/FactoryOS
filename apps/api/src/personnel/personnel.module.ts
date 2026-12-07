import{Body,Controller,Get,Module,Param,ParseUUIDPipe,Post,Query,Req,Res,UploadedFile,UseInterceptors}from'@nestjs/common';
import{FileInterceptor}from'@nestjs/platform-express';
import type{Response}from'express';
import{AuthRequest,Require,SessionOnly}from'../iam/policy';
import{InventoryModule}from'../inventory/inventory.module';
import{MAX_FILE_BYTES}from'../master/file-validation';
import{PersonnelService}from'./personnel.service';
@Controller('personnel') @SessionOnly()
export class PersonnelController{
 constructor(private readonly s:PersonnelService){}
 @Get('self') @Require('personnel.self') self(@Req()r:AuthRequest){return this.s.self(r);}
 @Get('options') @Require('hr.read') options(@Req()r:AuthRequest){return this.s.options(r);}
 @Get('employees') @Require('hr.read') list(@Req()r:AuthRequest,@Query()q:unknown){return this.s.list(r,q);}
 @Get('employees/:id') @Require('hr.read') detail(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string){return this.s.detail(r,id);}
 @Post('events') @Require('hr.write') event(@Req()r:AuthRequest,@Body()b:unknown){return this.s.createEvent(r,b);}
 @Post('events/:id/:action') eventAction(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Param('action')a:string,@Body()b:unknown){return this.s.eventAction(r,id,a,b);}
 @Post('apply-due') @Require('hr.approve') apply(@Req()r:AuthRequest){return this.s.apply(r);}
 @Get('private/:id') @Require('hr.private.read') private(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string){return this.s.private(r,id);}
 @Post('private/:id') @Require('hr.private.write') savePrivate(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.savePrivate(r,id,b);}
 @Get('bank/:id') @Require('hr.bank.read') bank(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string){return this.s.private(r,id,true);}
 @Post('bank/:id') @Require('hr.bank.write') saveBank(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.savePrivate(r,id,b,true);}
 @Post('export/private') @Require('hr.private.export') exportPrivate(@Req()r:AuthRequest,@Body()b:unknown){return this.s.exportPrivate(r,b);}
 @Post('export/bank') @Require('hr.bank.export') exportBank(@Req()r:AuthRequest,@Body()b:unknown){return this.s.exportPrivate(r,b,true);}
 @Get('contracts') @Require('hr.contract.read') contracts(@Req()r:AuthRequest){return this.s.contracts(r);}
 @Post('contracts') @Require('hr.contract.write') contract(@Req()r:AuthRequest,@Body()b:unknown){return this.s.contract(r,b);}
 @Post('contracts/:id/:action') contractAction(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Param('action')a:string,@Body()b:unknown){return this.s.contractAction(r,id,a,b);}
 @Get('reminders') @Require('hr.contract.read') reminders(@Req()r:AuthRequest){return this.s.reminders(r);}
 @Get('handovers') @Require('hr.read') handovers(@Req()r:AuthRequest){return this.s.handovers(r);}
 @Post('handovers/:id/:action') handover(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Param('action')a:string,@Body()b:unknown){return this.s.handover(r,id,a,b);}
 @Post('files/:id') @Require('hr.contract.write') @UseInterceptors(FileInterceptor('file',{limits:{fileSize:MAX_FILE_BYTES,files:1,fields:1,parts:2}})) upload(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@UploadedFile()f:Express.Multer.File,@Body()b:unknown){return this.s.upload(r,id,f,b);}
 @Get('files/:id/:fileId') @Require('hr.contract.download') async download(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Param('fileId',ParseUUIDPipe)fileId:string,@Res()res:Response){const f=await this.s.download(r,id,fileId);res.setHeader('Content-Type',f.mimeType);res.setHeader('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(f.originalName));res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.send(Buffer.from(f.content));}
}
@Module({imports:[InventoryModule],controllers:[PersonnelController],providers:[PersonnelService],exports:[PersonnelService]})
export class PersonnelModule{}
