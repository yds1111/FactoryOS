import { randomBytes } from 'node:crypto';
import { writeFileSync, existsSync } from 'node:fs';
if (existsSync('.env')) {
  console.log('.env 已存在，保留原配置。');
} else {
  const password = randomBytes(32).toString('hex');
  writeFileSync('.env', [
    'POSTGRES_USER=factoryos',
    'POSTGRES_DB=factoryos_dev',
    `POSTGRES_PASSWORD=${password}`,
    `DATABASE_URL=postgresql://factoryos:${password}@127.0.0.1:5432/factoryos_dev?schema=public`,
    'API_PORT=3001',
    'APP_ENV=development',
    'APP_ORIGIN=http://localhost:3000',
    'FACTORYOS_BASE_CURRENCY=CNY',
    'BUSINESS_TIME_ZONE=Asia/Shanghai',
    ''
  ].join('\n'), { flag: 'wx', mode: 0o600 });
  console.log('已生成本地 .env；随机密码不输出且不纳入版本控制。');
}
