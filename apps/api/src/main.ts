import 'reflect-metadata';
import { config } from 'dotenv';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

config({ path: resolve(__dirname, '../../../.env'), quiet: true });
async function bootstrap() {
  if (process.env.NODE_ENV === 'production' && !process.env.APP_ORIGIN?.startsWith('https://'))
    throw new Error('Production requires an HTTPS APP_ORIGIN');
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  const port = Number(process.env.API_PORT ?? 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid API_PORT');
  await app.listen(port, '127.0.0.1');
}
void bootstrap().catch(() => {
  console.error('API启动失败，请检查本地配置与端口占用。');
  process.exitCode = 1;
});
