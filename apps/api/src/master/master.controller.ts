import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { AuthRequest, SessionOnly } from '../iam/policy';
import { MasterService } from './master.service';
import { kindSchema } from './validation';
import { MAX_FILE_BYTES } from './file-validation';

@Controller('master')
@SessionOnly() // Each handler also performs action-specific RBAC and record scope in MasterService.
export class MasterController {
  constructor(private readonly master: MasterService) {}
  @Get(':kind')
  list(@Req() req: AuthRequest, @Param('kind') kind: string, @Query() query: unknown) { return this.master.list(req, kindSchema.parse(kind), query); }
  @Post(':kind')
  create(@Req() req: AuthRequest, @Param('kind') kind: string, @Body() body: unknown) { return this.master.create(req, kindSchema.parse(kind), body); }
  @Get(':kind/:id')
  get(@Req() req: AuthRequest, @Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string) { return this.master.get(req, kindSchema.parse(kind), id); }
  @Patch(':kind/:id')
  update(@Req() req: AuthRequest, @Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.master.update(req, kindSchema.parse(kind), id, body); }
  @Patch(':kind/:id/status')
  status(@Req() req: AuthRequest, @Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.master.status(req, kindSchema.parse(kind), id, body); }
  @Post('suppliers/:id/review')
  review(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.master.review(req, id, body); }
  @Get('products/:id/versions')
  versions(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Query() query: unknown) { return this.master.versions(req, id, query); }
  @Get(':kind/:id/audit')
  history(@Req() req: AuthRequest, @Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string, @Query() query: unknown) { return this.master.history(req, kindSchema.parse(kind), id, query); }
  @Get(':kind/:id/attachments')
  files(@Req() req: AuthRequest, @Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string, @Query() query: unknown) { return this.master.files(req, kindSchema.parse(kind), id, query); }
  @Post(':kind/:id/attachments')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 1, fieldSize: 100, parts: 2 } }))
  upload(@Req() req: AuthRequest, @Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: Express.Multer.File | undefined, @Body() body: unknown) {
    return this.master.upload(req, kindSchema.parse(kind), id, file, body);
  }
  @Get(':kind/:id/attachments/:fileId')
  async download(@Req() req: AuthRequest, @Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string, @Res() res: Response) {
    const file = await this.master.download(req, kindSchema.parse(kind), id, fileId);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="download.${file.mimeType === 'application/pdf' ? 'pdf' : file.mimeType === 'image/png' ? 'png' : 'jpg'}"; filename*=UTF-8''${encodeURIComponent(file.originalName).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16)}`)}`);
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
    res.setHeader('Content-Length', file.size);
    return res.send(Buffer.from(file.content));
  }
}
