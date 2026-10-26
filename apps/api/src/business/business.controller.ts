import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { AuthRequest, SessionOnly } from '../iam/policy';
import { MAX_FILE_BYTES } from '../master/file-validation';
import { BusinessService } from './business.service';
import { kindSchema } from './validation';

@Controller('business')
@SessionOnly()
export class BusinessController {
  constructor(private readonly business: BusinessService) {}
  @Get(':kind/options') options(@Req() req: AuthRequest, @Param('kind') kind: string, @Query() query: unknown) { return this.business.options(req, kindSchema.parse(kind), query); }
  @Get(':kind') list(@Req() req: AuthRequest, @Param('kind') kind: string, @Query() query: unknown) { return this.business.list(req, kindSchema.parse(kind), query); }
  @Post(':kind') create(@Req() req: AuthRequest, @Param('kind') kind: string, @Body() body: unknown) { return this.business.save(req, kindSchema.parse(kind), body); }
  @Get(':kind/:id') get(@Req() req: AuthRequest, @Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string) { return this.business.get(req, kindSchema.parse(kind), id); }
  @Patch(':kind/:id') update(@Req() req: AuthRequest, @Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.business.save(req, kindSchema.parse(kind), body, id); }
  @Post(':kind/:id/status') status(@Req() req: AuthRequest, @Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.business.transition(req, kindSchema.parse(kind), id, body); }
  @Get(':kind/:id/tracking') tracking(@Req() req: AuthRequest, @Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string) { return this.business.tracking(req, kindSchema.parse(kind), id); }
  @Get(':kind/:id/history') history(@Req() req: AuthRequest, @Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string, @Query() query: unknown) { return this.business.history(req, kindSchema.parse(kind), id, query); }
  @Post('contracts/:id/attachments')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 1, fieldSize: 30, parts: 2 } }))
  upload(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: Express.Multer.File | undefined, @Body() body: unknown) { return this.business.upload(req, id, file, body); }
  @Get('contracts/:id/attachments/:fileId')
  async download(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string, @Res() res: Response) {
    const file = await this.business.download(req, id, fileId);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="contract"; filename*=UTF-8''${encodeURIComponent(file.originalName).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16)}`)}`);
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
    res.setHeader('Content-Length', file.size);
    return res.send(Buffer.from(file.content));
  }
}
