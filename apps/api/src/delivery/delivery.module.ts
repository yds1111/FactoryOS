import {Body,Controller,Get,Module,Param,ParseUUIDPipe,Patch,Post,Query,Req,Res,UploadedFile,UseInterceptors} from '@nestjs/common';
import {FileInterceptor} from '@nestjs/platform-express';
import type {Response} from 'express';
import {z} from 'zod';
import {AuthRequest,Require,SessionOnly} from '../iam/policy';
import {InventoryModule} from '../inventory/inventory.module';
import {MAX_FILE_BYTES} from '../master/file-validation';
import {DeliveryService} from './delivery.service';
const kind=z.enum(['deliveries','returns']);
@Controller('delivery') @SessionOnly()
export class DeliveryController{
 constructor(private readonly service:DeliveryService){}
 @Get('options') @Require('delivery.read') options(@Req() r:AuthRequest){return this.service.options(r);}
 @Get('orders/:id/progress') @Require('delivery.read') progress(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string){return this.service.progress(r,id);}
 @Post('milestones') @Require('delivery.milestone.write') milestone(@Req() r:AuthRequest,@Body() b:unknown){return this.service.milestone(r,b);}
 @Post('deliveries') @Require('delivery.write') save(@Req() r:AuthRequest,@Body() b:unknown){return this.service.save(r,b);}
 @Patch('deliveries/:id') @Require('delivery.write') edit(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() b:unknown){return this.service.save(r,b,id);}
 @Post('deliveries/:id/:action') action(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Param('action') a:string,@Body() b:unknown){return this.service.action(r,id,a,b);}
 @Post('logistics') @Require('delivery.ship') logistics(@Req() r:AuthRequest,@Body() b:unknown){return this.service.logistics(r,b);}
 @Post('acceptances') @Require('delivery.accept') acceptance(@Req() r:AuthRequest,@Body() b:unknown){return this.service.acceptance(r,b);}
 @Post('returns') @Require('delivery.return.write') returns(@Req() r:AuthRequest,@Body() b:unknown){return this.service.createReturn(r,b);}
 @Post('returns/:id/:action') returnAction(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Param('action') a:string,@Body() b:unknown){return this.service.returnAction(r,id,a,b);}
 @Get(':kind') @Require('delivery.read') list(@Req() r:AuthRequest,@Param('kind') k:string,@Query() q:unknown){return this.service.list(r,kind.parse(k),q);}
 @Get(':kind/:id') @Require('delivery.read') get(@Req() r:AuthRequest,@Param('kind') k:string,@Param('id',ParseUUIDPipe) id:string){return this.service.get(r,kind.parse(k),id);}
 @Post('files/:kind/:id') @Require('delivery.attach') @UseInterceptors(FileInterceptor('file',{limits:{fileSize:MAX_FILE_BYTES,files:1,fields:1,parts:2,fieldSize:100}}))
 upload(@Req() r:AuthRequest,@Param('kind') k:string,@Param('id',ParseUUIDPipe) id:string,@UploadedFile() f:Express.Multer.File|undefined,@Body() b:unknown){return this.service.upload(r,kind.parse(k),id,f,b);}
 @Get('files/:kind/:id/:fileId') @Require('delivery.read')
 async download(@Req() r:AuthRequest,@Param('kind') k:string,@Param('id',ParseUUIDPipe) id:string,@Param('fileId',ParseUUIDPipe) fileId:string,@Res() res:Response){const f=await this.service.download(r,kind.parse(k),id,fileId);res.setHeader('Content-Type',f.mimeType);res.setHeader('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(f.originalName).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16)));res.setHeader('Content-Security-Policy',"sandbox; default-src 'none'");res.setHeader('Content-Length',f.size);return res.send(Buffer.from(f.content));}
}
@Module({imports:[InventoryModule],controllers:[DeliveryController],providers:[DeliveryService],exports:[DeliveryService]})
export class DeliveryModule{}
