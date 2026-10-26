import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import { AuthRequest, cookieName, preCsrfCookieName, Public, Require } from './policy';
import { RecoveryService } from './recovery.service';
@Controller()
export class RecoveryController {
  constructor(private readonly recovery: RecoveryService) {}
  @Post('auth/forgot-password') @Public()
  request(@Body() body: unknown, @Req() req: AuthRequest) { return this.recovery.request(body, req.ip ?? 'unknown'); }
  @Post('auth/reset-password') @Public()
  async reset(@Body() body: unknown, @Req() req: AuthRequest, @Res({ passthrough: true }) res: Response) {
    const result = await this.recovery.reset(body, req.ip ?? 'unknown');
    const options = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict' as const, path: '/' };
    res.clearCookie(cookieName(), options); res.clearCookie(preCsrfCookieName(), options);
    return result;
  }
  @Get('org/password-reset-requests') @Require('account.manage')
  list(@Req() req: AuthRequest, @Query() query: unknown) { return this.recovery.list(req, query); }
  @Post('org/accounts/:id/password-reset') @Require('account.manage')
  issue(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.recovery.issue(req, id, body); }
  @Post('org/password-reset-requests/:id/dismiss') @Require('account.manage')
  dismiss(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.recovery.dismiss(req, id, body); }
}
