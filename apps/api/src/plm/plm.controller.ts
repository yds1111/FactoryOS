import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { AuthRequest, SessionOnly } from '../iam/policy';
import { MAX_FILE_BYTES } from '../master/file-validation';
import { PlmService } from './plm.service';
@Controller('plm') @SessionOnly()
export class PlmController {
 constructor(private readonly plm:PlmService){}
 @Get('options') options(@Req() r:AuthRequest,@Query() q:unknown){return this.plm.options(r,q);}
 @Get('projects') list(@Req() r:AuthRequest,@Query() q:unknown){return this.plm.list(r,q);}
 @Post('projects') create(@Req() r:AuthRequest,@Body() b:unknown){return this.plm.saveProject(r,b);}
 @Get('projects/:id') get(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string){return this.plm.get(r,id);}
 @Get('projects/:id/history') projectHistory(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Query() q:unknown){return this.plm.projectHistory(r,id,q);}
 @Delete('projects/:id') delete(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() b:unknown){return this.plm.deleteProject(r,id,b);}
 @Patch('projects/:id') edit(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() b:unknown){return this.plm.saveProject(r,b,id);}
 @Post('projects/:id/tasks') task(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() b:unknown){return this.plm.saveTask(r,id,b);}
 @Patch('projects/:id/tasks/:taskId') editTask(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Param('taskId',ParseUUIDPipe) taskId:string,@Body() b:unknown){return this.plm.saveTask(r,id,b,taskId);}
 @Post('projects/:id/designs') design(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() b:unknown){return this.plm.saveDesign(r,id,b);}
 @Patch('projects/:id/designs/:designId') editDesign(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Param('designId',ParseUUIDPipe) designId:string,@Body() b:unknown){return this.plm.saveDesign(r,id,b,designId);}
 @Get('designs/:id') getDesign(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string){return this.plm.getDesign(r,id);}
 @Get('designs/:id/history') history(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string){return this.plm.history(r,id);}
 @Post('designs/:id/status') status(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() b:unknown){return this.plm.transition(r,id,b);}
 @Post('designs/:id/files') @UseInterceptors(FileInterceptor('file',{limits:{fileSize:MAX_FILE_BYTES,files:1,fields:3,parts:4,fieldSize:200}}))
 upload(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() b:unknown,@UploadedFile() file?:Express.Multer.File){return this.plm.upload(r,id,b,file);}
 @Get('designs/:id/files/:fileId') async download(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Param('fileId',ParseUUIDPipe) fileId:string,@Res() res:Response){const file=await this.plm.download(r,id,fileId);res.setHeader('Content-Type',file.mimeType);res.setHeader('Content-Disposition',`attachment; filename="drawing"; filename*=UTF-8''${encodeURIComponent(file.originalName).replace(/['()*]/g,c=>`%${c.charCodeAt(0).toString(16)}`)}`);res.setHeader('Content-Security-Policy',"sandbox; default-src 'none'");res.setHeader('X-Content-Type-Options','nosniff');return res.send(Buffer.from(file.content));}
}
