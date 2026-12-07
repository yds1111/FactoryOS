import 'reflect-metadata';
import { config } from 'dotenv';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { AppModule, DatabaseService } from './app.module';
import { deploymentConfig, trustedIngress, trustLocalProxy, verifyPrivateDatabase } from './deployment';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { BUSINESS_DEFAULTS } from '@factoryos/shared';

if (!['production', 'test'].includes(process.env.NODE_ENV ?? '') &&
    !['staging', 'production', 'test'].includes(process.env.APP_ENV ?? '')) {
  config({ path: resolve(__dirname, '../../../.env'), quiet: true });
}
async function bootstrap() {
  if ((process.env.FACTORYOS_BASE_CURRENCY && process.env.FACTORYOS_BASE_CURRENCY !== BUSINESS_DEFAULTS.baseCurrency)
    || (process.env.BUSINESS_TIME_ZONE && process.env.BUSINESS_TIME_ZONE !== BUSINESS_DEFAULTS.timeZone))
    throw new Error('R0 requires confirmed CNY and Asia/Shanghai; company versioned configuration is a later migration');
  const deployed = deploymentConfig(process.env);
  if (deployed) await verifyPrivateDatabase(deployed);
  const port = Number(process.env.API_PORT ?? 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid API_PORT');
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  try {
    app.disable('x-powered-by');
    if (deployed) {
      app.set('trust proxy', trustLocalProxy);
      app.use(trustedIngress(deployed));
      const rows = await app.get(DatabaseService).$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
      if (rows[0]?.name !== deployed.database) throw new Error('数据库实际身份不符');
    }
    app.enableShutdownHooks();
    await app.listen(port, '127.0.0.1');
  } catch (error) {
    await app.close();
    throw error;
  }
}
void bootstrap().catch(() => {
  console.error('API启动失败，请检查本地配置与端口占用。');
  process.exitCode = 1;
});
