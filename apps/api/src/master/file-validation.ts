import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { PDFDocument, PDFDict, PDFName, PDFArray } from 'pdf-lib';

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export async function validateAttachment(file?: Express.Multer.File) {
  if (!file?.buffer?.length || file.size > MAX_FILE_BYTES) throw new BadRequestException('请选择1个不超过5MB的附件');
  // Multer decodes multipart names as latin1; normalize browser UTF-8 names conservatively.
  let name = file.originalname;
  if ([...name].some(c => c.charCodeAt(0) > 127) && [...name].every(c => c.charCodeAt(0) <= 255)) {
    const decoded = Buffer.from(name, 'latin1').toString('utf8');
    if (!decoded.includes('\ufffd')) name = decoded;
  }
  if (name.length > 120 || [...name].some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 || '/\\:'.includes(c)) || name.startsWith('.')) throw new BadRequestException('附件名称不合法');
  const extension = name.split('.').pop()?.toLowerCase();
  const mime = extension === 'pdf' ? 'application/pdf' : extension === 'png' ? 'image/png' : ['jpg', 'jpeg'].includes(extension ?? '') ? 'image/jpeg' : undefined;
  if (!mime || file.mimetype !== mime) throw new BadRequestException('仅支持扩展名与内容匹配的PDF、PNG、JPEG');
  try {
    if (mime === 'application/pdf') {
      if (file.buffer.subarray(0, 5).toString() !== '%PDF-' || !file.buffer.subarray(-1024).includes(Buffer.from('%%EOF'))) throw new Error('invalid pdf');
      const document = await PDFDocument.load(file.buffer, { ignoreEncryption: false, throwOnInvalidObject: true, updateMetadata: false });
      if (!document.getPageCount() || document.getPageCount() > 500) throw new Error('page count');
      const prohibited = new Set(['JS', 'JavaScript', 'AA', 'OpenAction', 'Launch', 'EmbeddedFiles', 'EmbeddedFile', 'RichMedia', 'XFA', 'URI', 'SubmitForm', 'ImportData', 'GoToR']);
      const seen = new Set<unknown>();
      const inspect = (value: unknown) => {
        if (seen.has(value)) return;
        seen.add(value);
        if (value instanceof PDFName && prohibited.has(value.decodeText())) throw new Error('active content');
        if (value instanceof PDFDict) for (const [key, child] of value.entries()) { inspect(key); inspect(child); }
        if (value instanceof PDFArray) for (const child of value.asArray()) inspect(child);
      };
      for (const [, value] of document.context.enumerateIndirectObjects()) inspect(value);
    } else {
      const picture = sharp(file.buffer, { limitInputPixels: 20_000_000, failOn: 'warning', animated: false });
      const metadata = await picture.metadata();
      if ((mime === 'image/png' && metadata.format !== 'png') || (mime === 'image/jpeg' && metadata.format !== 'jpeg') || (metadata.pages ?? 1) !== 1) throw new Error('type mismatch');
      await picture.stats(); // Fully decode, not just inspect the header.
    }
  } catch { throw new BadRequestException('附件损坏、类型不匹配、已加密、尺寸超限或包含不允许的活动内容'); }
  return { originalName: name, mimeType: mime, size: file.size, sha256: createHash('sha256').update(file.buffer).digest('hex'), content: new Uint8Array(file.buffer) };
}
