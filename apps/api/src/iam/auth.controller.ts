import { Body, Controller, Get, Post, Req, Res } from '@nestjs/common';
import type { Response } from 'express';
import { AuthService } from './auth.service';
import { AuthRequest, cookieName, preCsrfCookieName, Public, SensitiveAllowed, SessionOnly, scopeFor } from './policy';
import { randomToken } from './password';
import { loginSchema, passwordChangeSchema } from './validation';
import { BUSINESS_DEFAULTS, businessDate } from '@factoryos/shared';

const cookieOptions = () => ({ httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict' as const, path: '/' });

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Get('csrf') @Public()
  csrf(@Res({ passthrough: true }) response: Response) {
    const token = randomToken();
    response.setHeader('Cache-Control', 'no-store');
    response.cookie(preCsrfCookieName(), token, { ...cookieOptions(), maxAge: 10 * 60 * 1000 });
    return { csrfToken: token };
  }

  @Post('login') @Public()
  async login(@Body() body: unknown, @Req() req: AuthRequest, @Res({ passthrough: true }) response: Response) {
    const input = loginSchema.parse(body);
    const result = await this.auth.login(input.username, input.password, req.ip ?? 'unknown');
    response.cookie(cookieName(), result.raw, { ...cookieOptions(), expires: result.expiresAt });
    response.clearCookie(preCsrfCookieName(), cookieOptions());
    response.setHeader('Cache-Control', 'no-store');
    return { csrfToken: result.csrfToken, mustChangePassword: result.mustChangePassword };
  }

  @Get('me') @SessionOnly() @SensitiveAllowed()
  me(@Req() req: AuthRequest, @Res({ passthrough: true }) response: Response) {
    response.setHeader('Cache-Control', 'no-store');
    const user = req.principal!;
    return {
      id: user.id, username: user.username, name: user.employee.name,
      businessConfig: { ...BUSINESS_DEFAULTS, businessDate: businessDate() },
      departmentId: user.employee.departmentId, departmentName: user.employee.department.name,
      roles: user.roles.map(r => ({ code: r.role.code, name: r.role.name, scope: r.role.scope })),
      permissions: [...new Set(user.roles.flatMap(r => r.role.permissions.map(p => p.permissionCode)))].filter(p => scopeFor(user, p)),
      permissionScopes: Object.fromEntries(user.roles.flatMap(r => r.role.permissions.map(p => [p.permissionCode, scopeFor(user, p.permissionCode)]))),
      mustChangePassword: user.mustChangePassword, csrfToken: req.csrfToken,
    };
  }

  @Post('logout') @SessionOnly() @SensitiveAllowed()
  async logout(@Req() req: AuthRequest, @Res({ passthrough: true }) response: Response) {
    await this.auth.logout(req.principal!.id, req.sessionId!, req.ip ?? 'unknown');
    response.clearCookie(cookieName(), cookieOptions());
    return { message: '已退出登录' };
  }

  @Post('password') @SessionOnly() @SensitiveAllowed()
  async password(@Body() body: unknown, @Req() req: AuthRequest, @Res({ passthrough: true }) response: Response) {
    const input = passwordChangeSchema.parse(body);
    await this.auth.changePassword(req.principal!.id, req.sessionId!, input.currentPassword, input.newPassword, req.ip ?? 'unknown');
    response.clearCookie(cookieName(), cookieOptions());
    return { message: '密码已修改，所有会话已退出，请重新登录' };
  }
}
