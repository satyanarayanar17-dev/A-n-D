import { ArgumentsHost, Body, Catch, Controller, ExceptionFilter, Get, HttpException, Param, Post, Query, Res, UploadedFile, UseFilters, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Allow, Ctx, Permission, RequestContext } from '@vendure/core';
import type { NextFunction, Request, Response } from 'express';
import { LocalRequestBudget } from '../local-workflows/request-limits';
import { MAX_UPLOAD_BYTES, MEDIA_REJECTION_MESSAGES } from './media-rules';
import { MediaService } from './media.service';

export const COMMUNITY_ROUTE = '/community';
const REQUESTS_PER_FIVE_MINUTES = 1500;
const budget = new LocalRequestBudget();

/**
 * Mounted before Nest's parsers on /community only. The REST routes sit outside `localApiRequestLimits` (which covers
 * the GraphQL endpoints), so they get their own per-socket ceiling. Anonymous callers are refused later by the
 * Authenticated guard, before any multipart body is read.
 */
export function communityRequestLimit(req: Request, res: Response, next: NextFunction) {
  if (!budget.consume(req.socket.remoteAddress ?? 'local-unknown', REQUESTS_PER_FIVE_MINUTES, 300_000)) {
    res.setHeader('Retry-After', '300');
    return res.status(429).json({ ok: false, code: 'RATE_LIMITED', message: 'Too many requests. Try again later.' });
  }
  return next();
}

/** multer's own refusals (too large, a second file, an unexpected field) become the same typed JSON as every other refusal. */
@Catch(HttpException)
export class UploadErrorFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    const status = exception.getStatus();
    const message = exception.message ?? '';
    const [code, text] = status === 413 ? ['FILE_TOO_LARGE', MEDIA_REJECTION_MESSAGES.FILE_TOO_LARGE]
      : /unexpected field|too many files/i.test(message) ? ['TOO_MANY_FILES', 'Upload exactly one image in the "file" field.']
      : status === 429 ? ['RATE_LIMITED', 'Too many requests. Try again later.']
      : ['INVALID_UPLOAD', 'The upload could not be read. Send one image as multipart form data.'];
    response.status(status === 413 || status === 429 ? status : 400).json({ ok: false, code, message: text });
  }
}

const MEDIA_HEADERS = {
  'Content-Type': 'image/webp',
  'Cache-Control': 'private, max-age=60',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; sandbox",
  'Cross-Origin-Resource-Policy': 'same-site',
  'Content-Disposition': 'inline; filename="image.webp"',
} as const;

@Controller('community')
export class CommunityMediaController {
  constructor(private readonly media: MediaService) {}

  /** Guards run before interceptors, so an anonymous request is refused before multer reads a byte of the body. */
  @Post('uploads')
  @Allow(Permission.Authenticated)
  @UseFilters(UploadErrorFilter)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 4, parts: 6, fieldSize: 1024, fieldNameSize: 40 } }))
  async upload(@Ctx() ctx: RequestContext, @UploadedFile() file: { buffer: Buffer; size: number } | undefined, @Body() body: { purpose?: unknown } | undefined, @Res() res: Response) {
    const outcome = await this.media.upload(ctx, { purpose: body?.purpose, file });
    if (outcome.status === 429) res.setHeader('Retry-After', '3600');
    res.status(outcome.status).json(outcome.body);
  }

  /** Approved media to active members and any state to the owner. Everything else is the same 404. */
  @Get('media/:id')
  @Allow(Permission.Authenticated)
  async serve(@Ctx() ctx: RequestContext, @Param('id') id: string, @Query('size') size: string | undefined, @Res() res: Response) {
    const served = await this.media.serve(ctx, id, size === 'thumb');
    if (served.status !== 200) {
      res.status(404).setHeader('Cache-Control', 'no-store').json({ ok: false, code: 'NOT_FOUND', message: 'Not found.' });
      return;
    }
    for (const [name, value] of Object.entries(MEDIA_HEADERS)) res.setHeader(name, value);
    res.status(200).end(served.bytes);
  }
}
