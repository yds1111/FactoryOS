import { Body,Controller,Delete,Get,Module,Param,ParseUUIDPipe,Patch,Post,Query,Req,Res,UploadedFile,UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { z } from 'zod';
import { DatabaseModule } from '../database.module';
import { AuthRequest,SessionOnly,Require } from '../iam/policy';
import { MAX_FILE_BYTES } from '../master/file-validation';
import { ProcurementService } from './procurement.service';
const kind=z.enum(['requests','orders','quotes']);
@Controller('procurement') @SessionOnly()
export class ProcurementController {
 constructor(private readonly procurement:ProcurementService){}
 @Get('options') @Require('purchase.read') options(@Req() r:AuthRequest){return this.procurement.options(r);}
 @Get('receiving') @Require('purchase.receive') receiving(@Req() r:AuthRequest,@Query() q:unknown){return this.procurement.receiving(r,q);}
 @Post('projects') @Require('purchase.project.write') project(@Req() r:AuthRequest,@Body() b:unknown){return this.procurement.project(r,b);}
 @Get('projects/:id/history') @Require('purchase.read') projectHistory(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Query() q:unknown){return this.procurement.projectHistory(r,id,q);}
 @Post('projects/:id/complete') @Require('purchase.project.write') completeProject(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() b:unknown){return this.procurement.changeProject(r,id,'complete',b);}
 @Delete('projects/:id') @Require('purchase.project.write') deleteProject(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() b:unknown){return this.procurement.changeProject(r,id,'delete',b);}
 @Post('demands') @Require('purchase.request.write') demand(@Req() r:AuthRequest,@Body() b:unknown){return this.procurement.demand(r,b);}
 @Post('quotes') @Require('purchase.quote') quote(@Req() r:AuthRequest,@Body() b:unknown){return this.procurement.quoteCreate(r,b);}
 @Post('requests') @Require('purchase.request.write') request(@Req() r:AuthRequest,@Body() b:unknown){return this.procurement.saveRequest(r,b);}
 @Patch('requests/:id') @Require('purchase.request.write') requestEdit(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() b:unknown){return this.procurement.saveRequest(r,b,id);}
 @Post('requests/:id/actions/:action') requestAction(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Param('action') action:string,@Body() b:unknown){return this.procurement.requestAction(r,id,action,b);}
 @Post('orders') @Require('purchase.order.write') order(@Req() r:AuthRequest,@Body() b:unknown){return this.procurement.saveOrder(r,b);}
 @Patch('orders/:id') @Require('purchase.order.write') orderEdit(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() b:unknown){return this.procurement.saveOrder(r,b,id);}
 @Post('orders/:id/actions/:action') orderAction(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Param('action') action:string,@Body() b:unknown){return this.procurement.orderAction(r,id,action,b);}
 @Post('orders/:id/receipts') @Require('purchase.receive') receipt(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() b:unknown){return this.procurement.receive(r,id,b);}
 @Get(':kind') @Require('purchase.read') list(@Req() r:AuthRequest,@Param('kind') k:string,@Query() q:unknown){return this.procurement.list(r,z.enum(['requests','orders','quotes','demands','projects']).parse(k),q);}
 @Get(':kind/:id') @Require('purchase.read') get(@Req() r:AuthRequest,@Param('kind') k:string,@Param('id',ParseUUIDPipe) id:string){return this.procurement.get(r,kind.parse(k),id);}
 @Post(':kind/:id/attachments') @UseInterceptors(FileInterceptor('file',{limits:{fileSize:MAX_FILE_BYTES,files:1,fields:2,parts:3,fieldSize:200}}))
 upload(@Req() r:AuthRequest,@Param('kind') k:string,@Param('id',ParseUUIDPipe) id:string,@UploadedFile() f:Express.Multer.File|undefined,@Body() b:unknown){return this.procurement.upload(r,kind.parse(k),id,f,b);}
 @Get(':kind/:id/attachments/:fileId')
 async download(@Req() r:AuthRequest,@Param('kind') k:string,@Param('id',ParseUUIDPipe) id:string,@Param('fileId',ParseUUIDPipe) fileId:string,@Query() q:unknown,@Res() res:Response){const f=await this.procurement.download(r,kind.parse(k),id,fileId,q);res.setHeader('Content-Type',f.mimeType);res.setHeader('Content-Disposition',`attachment; filename="download.${f.mimeType==='application/pdf'?'pdf':f.mimeType==='image/png'?'png':'jpg'}"; filename*=UTF-8''${encodeURIComponent(f.originalName).replace(/['()*]/g,c=>`%${c.charCodeAt(0).toString(16)}`)}`);res.setHeader('Content-Security-Policy',"sandbox; default-src 'none'");res.setHeader('Content-Length',f.size);return res.send(Buffer.from(f.content));}
}
@Module({imports:[DatabaseModule],controllers:[ProcurementController],providers:[ProcurementService],exports:[ProcurementService]})
export class ProcurementModule{}
