import { isIP } from 'node:net';
import { lookup } from 'node:dns/promises';
import type { Request, RequestHandler } from 'express';
import { safeEqual } from './iam/password';

const loopback = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
const synthetic = /(?:^|[_-])(test|demo|dev|development|staging|preview|restore)(?:[_-]|$)/i;
const privateV4 = (address: string) =>
  isIP(address) === 4 && /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2[0-9]|3[01])\.)/.test(address);

export function deploymentConfig(env: NodeJS.ProcessEnv) {
  const deployed = env.APP_ENV === 'production' || env.APP_ENV === 'staging';
  if (!deployed && env.NODE_ENV !== 'production') return null;
  if (!deployed || env.NODE_ENV !== 'production') throw new Error('部署必须明确应用和运行环境');
  const origin = new URL(env.APP_ORIGIN ?? '');
  if (origin.protocol !== 'https:' || origin.origin !== env.APP_ORIGIN) throw new Error('部署必须配置精确 HTTPS Origin');
  const db = new URL(env.DATABASE_URL ?? '');
  const name = db.pathname.slice(1);
  if (!['postgresql:', 'postgres:'].includes(db.protocol) || !db.username || !db.password ||
      !/^[a-z][a-z0-9_]{2,62}$/.test(name) || name !== env.FACTORYOS_EXPECTED_DB)
    throw new Error('数据库配置与预期身份不符');
  if (env.APP_ENV === 'production') {
    const literal = db.hostname.replace(/^\[|\]$/g, '');
    const dnsName = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,62}$/i.test(literal);
    if (synthetic.test(name) || (!privateV4(literal) && !dnsName) ||
      db.searchParams.has('host') || db.searchParams.getAll('sslmode').join() !== 'require' ||
      db.searchParams.getAll('sslaccept').join() !== 'strict')
      throw new Error('正式库要求私网端点与严格数据库 TLS');
    if (origin.port || origin.hostname === 'localhost' || isIP(origin.hostname.replace(/^\[|\]$/g, '')) ||
      !origin.hostname.includes('.') || /\.(test|local|invalid|example|localhost)$/.test(origin.hostname))
      throw new Error('正式应用必须使用已确认的 HTTPS 域名');
  } else if (!synthetic.test(name)) {
    throw new Error('预发布库名必须明确标识隔离环境');
  }
  const proxyToken = env.FACTORYOS_PROXY_TOKEN;
  if (!proxyToken || !/^[a-f0-9]{64}$/.test(proxyToken)) throw new Error('需要独立的反向代理凭据');
  return { origin: origin.origin, host: origin.host, database: name, proxyToken,
    productionDatabaseHost: env.APP_ENV === 'production' ? db.hostname : undefined };
}

type Deployment = NonNullable<ReturnType<typeof deploymentConfig>>;

export async function verifyPrivateDatabase(config: Deployment, resolveHost: typeof lookup = lookup) {
  const host = config.productionDatabaseHost;
  if (!host || privateV4(host)) return;
  const endpoints = await resolveHost(host, { all: true, verbatim: true });
  if (!endpoints.length || endpoints.some(endpoint => !privateV4(endpoint.address)))
    throw new Error('正式数据库 DNS 必须仅解析为私网地址');
}

export function trustedIngress(config: Deployment): RequestHandler {
  return (req: Request, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    const token = req.headers['x-factoryos-ingress'];
    const address = req.headers['x-forwarded-for'];
    if (!loopback.includes(req.socket.remoteAddress ?? '') || typeof token !== 'string' || !safeEqual(token, config.proxyToken) ||
      req.headers.host !== config.host || req.headers['x-forwarded-proto'] !== 'https' ||
      typeof address !== 'string' || !isIP(address)) {
      res.status(403).json({ message: '请求未经过受信 HTTPS 入口' });
      return;
    }
    next();
  };
}

export function trustLocalProxy(address: string, hops: number) {
  return hops === 0 && loopback.includes(address);
}
