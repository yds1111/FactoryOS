import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { AuthRequest, SessionOnly } from '../iam/policy';
import { MAX_FILE_BYTES } from '../master/file-validation';
import { WorkplaceService } from './workplace.service';

@Controller('workplace')
@SessionOnly()
export class WorkplaceController {
  constructor(private readonly service: WorkplaceService) {}
  @Get('options') options(@Req() r: AuthRequest, @Query() q: unknown) { return this.service.options(r, q); }
  @Get('summary') summary(@Req() r: AuthRequest, @Query() q: unknown) { return this.service.summary(r, q); }
  @Get('tasks') tasks(@Req() r: AuthRequest, @Query() q: unknown) { return this.service.tasks(r, q); }
  @Post('tasks') assign(@Req() r: AuthRequest, @Body() b: unknown) { return this.service.assign(r, b); }
  @Get('tasks/:id') task(@Req() r: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.service.getTask(r, id); }
  @Get('tasks/:id/comments') comments(@Req() r: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Query() q: unknown) { return this.service.comments(r, id, q); }
  @Post('tasks/:id/comments') comment(@Req() r: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() b: unknown) { return this.service.comment(r, id, b); }
  @Get('reports') reports(@Req() r: AuthRequest, @Query() q: unknown) { return this.service.reports(r, q); }
  @Post('reports') create(@Req() r: AuthRequest, @Body() b: unknown) { return this.service.save(r, b); }
  @Get('reports/:id') report(@Req() r: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.service.getReport(r, id); }
  @Patch('reports/:id') edit(@Req() r: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() b: unknown) { return this.service.save(r, b, id); }
  @Post('reports/:id/submit') submit(@Req() r: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() b: unknown) { return this.service.submit(r, id, b); }
  @Post('reports/:id/review') review(@Req() r: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() b: unknown) { return this.service.review(r, id, b); }
  @Get('reports/:id/history') history(@Req() r: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Query() q: unknown) { return this.service.history(r, id, q); }
  @Post('reports/:id/photos')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 1, fieldSize: 30, parts: 2 } }))
  upload(@Req() r: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: Express.Multer.File | undefined, @Body() b: unknown) { return this.service.upload(r, id, file, b); }
  @Get('reports/:id/photos/:fileId')
  async download(@Req() r: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string, @Res() res: Response) {
    const file = await this.service.download(r, id, fileId);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="photo"; filename*=UTF-8''${encodeURIComponent(file.originalName).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16)}`)}`);
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
    res.setHeader('Content-Length', file.size);
    return res.send(Buffer.from(file.content));
  }
}
