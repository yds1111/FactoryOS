import{Body,Controller,Get,Module,Param,ParseUUIDPipe,Patch,Post,Query,Req,Res,UploadedFile,UseInterceptors}from'@nestjs/common';
import type{Response}from'express';
import{FileInterceptor}from'@nestjs/platform-express';
import{AuthRequest,Require,SessionOnly}from'../iam/policy';
import{InventoryModule}from'../inventory/inventory.module';
import{MAX_FILE_BYTES}from'../master/file-validation';
import{QualityService}from'./quality.service';
import{QualityTraceService}from'./trace.service';
@Controller('quality') @SessionOnly()
export class QualityController{
 constructor(private readonly s:QualityService,private readonly traceService:QualityTraceService){}
 @Get('options') @Require('quality.read') options(@Req()r:AuthRequest){return this.s.options(r);}
 @Get('standards') @Require('quality.read') standards(@Req()r:AuthRequest){return this.s.standards(r);}
 @Post('standards') @Require('quality.standard.write') standard(@Req()r:AuthRequest,@Body()b:unknown){return this.s.createStandard(r,b);}
 @Post('standards/:id/approve') @Require('quality.standard.approve') approveStandard(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.approveStandard(r,id,b);}
 @Post('defects') @Require('quality.standard.write') defect(@Req()r:AuthRequest,@Body()b:unknown){return this.s.createDefect(r,b);}
 @Get('records') @Require('quality.read') list(@Req()r:AuthRequest,@Query()q:unknown){return this.s.list(r,q);}
 @Get('records/:id') @Require('quality.read') get(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string){return this.s.get(r,id);}
 @Post('records') @Require('quality.inspect') record(@Req()r:AuthRequest,@Body()b:unknown){return this.s.save(r,b);}
 @Patch('records/:id') @Require('quality.inspect') edit(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.save(r,b,id);}
 @Post('records/:id/:action') recordAction(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Param('action')a:string,@Body()b:unknown){return this.s.recordAction(r,id,a,b);}
 @Post('dispositions') @Require('quality.disposition') disposition(@Req()r:AuthRequest,@Body()b:unknown){return this.s.disposition(r,b);}
 @Post('dispositions/:id/:action') dispositionAction(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Param('action')a:string,@Body()b:unknown){return this.s.dispositionAction(r,id,a,b);}
 @Get('capas') @Require('quality.capa.work') capas(@Req()r:AuthRequest){return this.s.capas(r);}
 @Post('capas') @Require('quality.capa.write') capa(@Req()r:AuthRequest,@Body()b:unknown){return this.s.createCapa(r,b);}
 @Post('capas/:id/:action') capaAction(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Param('action')a:string,@Body()b:unknown){return this.s.capaAction(r,id,a,b);}
 @Get('dashboard') @Require('quality.read') dashboard(@Req()r:AuthRequest){return this.s.dashboard(r);}
 @Get('trace/:id') @Require('quality.read') trace(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string){return this.traceService.trace(r,id);}
 @Post('files/:id') @Require('quality.attach') @UseInterceptors(FileInterceptor('file',{limits:{fileSize:MAX_FILE_BYTES,files:1,fields:1,parts:2}})) upload(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@UploadedFile()f:Express.Multer.File,@Body()b:unknown){return this.s.upload(r,id,f,b);}
 @Get('files/:id/:fileId') @Require('quality.read') async download(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Param('fileId',ParseUUIDPipe)fileId:string,@Res()res:Response){const f=await this.s.download(r,id,fileId);res.setHeader('Content-Type',f.mimeType);res.setHeader('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(f.originalName));res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.send(Buffer.from(f.content));}
}
@Module({imports:[InventoryModule],controllers:[QualityController],providers:[QualityService,QualityTraceService],exports:[QualityService]})
export class QualityModule{}
