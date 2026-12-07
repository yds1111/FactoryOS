import{enforceEmploymentDates}from'../personnel/effective';
import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DatabaseService } from '../database.service';
import { AuthRequest, cookieName, preCsrfCookieName, readCookie, scopeFor, userInclude } from './policy';
import { digest, safeEqual } from './password';
import type { Response } from 'express';

@Injectable()
export class SecurityGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly db: DatabaseService) {}
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<AuthRequest>();
    const response = context.switchToHttp().getResponse<Response>();
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    const targets = [context.getHandler(), context.getClass()];
    const isPublic = this.reflector.getAllAndOverride<boolean>('public', targets);
    // Liveness must survive database failure; readiness checks its own dependency.
    // Every business/authentication request still applies due employment revocations.
    if (!(isPublic && req.method === 'GET' && ['/health', '/health/ready'].includes(req.path))) {
      await enforceEmploymentDates(this.db);
    }
    const mutating = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    if (mutating) {
      const origin = process.env.APP_ORIGIN ?? 'http://localhost:3000';
      if (req.headers.origin !== origin) throw new ForbiddenException('请求来源不允许');
    }
    if (isPublic) {
      if (mutating) {
        const cookie = readCookie(req, preCsrfCookieName());
        const token = req.headers['x-csrf-token'];
        if (!cookie || typeof token !== 'string' || !safeEqual(cookie, token)) throw new ForbiddenException('CSRF校验失败');
      }
      return true;
    }
    const raw = readCookie(req, cookieName());
    if (!/^[a-f0-9]{64}$/.test(raw)) throw new UnauthorizedException('请先登录');
    const session = await this.db.session.findUnique({ where: { tokenHash: digest(raw) }, include: { user: { include: userInclude } } });
    if (!session || session.expiresAt <= new Date() || !session.user.enabled || !session.user.employee.active || !session.user.employee.department.active)
      throw new UnauthorizedException('会话已失效，请重新登录');
    req.principal = session.user;
    req.sessionId = session.id;
    req.csrfToken = session.csrfToken;
    if (mutating) {
      const token = req.headers['x-csrf-token'];
      if (typeof token !== 'string' || !safeEqual(token, session.csrfToken)) throw new ForbiddenException('CSRF校验失败');
    }
    if (session.user.mustChangePassword && !this.reflector.getAllAndOverride<boolean>('passwordChangeAllowed', targets))
      throw new ForbiddenException('请先修改初始密码');
    const permission = this.reflector.getAllAndOverride<string>('permission', targets);
    if (!permission || (permission !== 'session' && !scopeFor(session.user, permission))) {
      await this.db.auditLog.create({ data: { actorId: session.user.id, action: 'access.denied', outcome: 'DENIED', ip: req.ip, details: { method: req.method, handler: context.getClass().name + '.' + context.getHandler().name } } });
      throw new ForbiddenException('没有此操作权限');
    }
    // Global management actions never inherit a department/self-scoped grant.
    if (permission && ['account.manage', 'role.manage', 'department.write', 'position.write', 'audit.read'].includes(permission)
        && scopeFor(session.user, permission) !== 'ALL') throw new ForbiddenException('此操作需要全公司范围权限');
    return true;
  }
}
