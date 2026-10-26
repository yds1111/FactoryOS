import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import type { Response } from 'express';

@Catch()
export class ApiErrorFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    if (exception instanceof HttpException) return response.status(exception.getStatus()).json(exception.getResponse());
    if (exception instanceof ZodError) return response.status(400).json({ message: '输入格式不正确', errors: exception.issues.map(i => ({ field: i.path.join('.'), message: i.message })) });
    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') return response.status(409).json({ message: '编号或关联已存在' });
      if (exception.code === 'P2003' || exception.code === 'P2025') return response.status(400).json({ message: '关联记录不存在或仍被使用' });
    }
    // Never return database connection strings, SQL, password hashes or stack traces.
    return response.status(500).json({ message: '服务暂时无法完成请求' });
  }
}
