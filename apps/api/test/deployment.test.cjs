const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { test } = require('node:test');
const { deploymentConfig, trustedIngress, trustLocalProxy, verifyPrivateDatabase } = require('../src/deployment');

const password = randomBytes(16).toString('hex');
const token = randomBytes(32).toString('hex');
const expected = {
  APP_ENV: 'production', NODE_ENV: 'production', APP_ORIGIN: 'https://erp.corp.internal',
  FACTORYOS_EXPECTED_DB: 'factoryos_live', FACTORYOS_PROXY_TOKEN: token,
  DATABASE_URL: 'postgresql://runtime:' + password + '@10.0.1.2/factoryos_live?sslmode=require&sslaccept=strict',
};

test('部署环境、精确来源、隔离库名和数据库 TLS 参数必须匹配', () => {
  assert.equal(deploymentConfig({ APP_ENV: 'test', NODE_ENV: 'test' }), null);
  assert.equal(deploymentConfig(expected).database, 'factoryos_live');
  assert.throws(() => deploymentConfig({ ...expected, APP_ENV: 'test' }));
  assert.throws(() => deploymentConfig({ ...expected, APP_ORIGIN: 'https://erp.corp.internal/' }));
  assert.throws(() => deploymentConfig({ ...expected, FACTORYOS_EXPECTED_DB: 'some_other_db' }));
  assert.throws(() => deploymentConfig({ ...expected, FACTORYOS_PROXY_TOKEN: 'short' }));
  assert.throws(() => deploymentConfig({ ...expected, DATABASE_URL: expected.DATABASE_URL.replace('10.0.1.2', '127.0.0.1') }));
  assert.throws(() => deploymentConfig({ ...expected, DATABASE_URL: expected.DATABASE_URL.replace('10.0.1.2', '127.1') }));
  assert.throws(() => deploymentConfig({ ...expected, DATABASE_URL: expected.DATABASE_URL.replace('10.0.1.2', '192.0.2.10') }));
  assert.throws(() => deploymentConfig({ ...expected, DATABASE_URL: expected.DATABASE_URL + '&sslmode=prefer' }));
  assert.throws(() => deploymentConfig({ ...expected, DATABASE_URL: expected.DATABASE_URL + '&host=/tmp' }));
  assert.throws(() => deploymentConfig({ ...expected, APP_ENV: 'staging' }));
  assert.equal(deploymentConfig({
    ...expected, APP_ENV: 'staging', FACTORYOS_EXPECTED_DB: 'factoryos_staging',
    DATABASE_URL: expected.DATABASE_URL.replace('factoryos_live', 'factoryos_staging'),
  }).database, 'factoryos_staging');
});

test('正式数据库域名只允许解析到 RFC 1918 私网 IPv4', async () => {
  const config = deploymentConfig({ ...expected, DATABASE_URL: expected.DATABASE_URL.replace('10.0.1.2', 'pg.corp.internal') });
  await verifyPrivateDatabase(config, async () => [{ address: '172.16.0.2', family: 4 }]);
  await assert.rejects(verifyPrivateDatabase(config, async () => [
    { address: '10.0.1.2', family: 4 }, { address: '192.0.2.4', family: 4 },
  ]));
  await assert.rejects(verifyPrivateDatabase(config, async () => []));
});

test('入口只信任回环连接、精确域名、受信凭据及单一客户端 IP', () => {
  const ingress = trustedIngress(deploymentConfig(expected));
  const headers = {
    host: 'erp.corp.internal', 'x-forwarded-for': '192.0.2.5', 'x-forwarded-proto': 'https', 'x-factoryos-ingress': token,
  };
  function check(remoteAddress, overrides, allowed) {
    let status;
    let next = false;
    const response = { setHeader: (name, value) => assert.deepEqual([name, value], ['Cache-Control', 'no-store']),
      status: code => { status = code; return response; }, json() {} };
    ingress({ socket: { remoteAddress }, headers: { ...headers, ...overrides } }, response, () => { next = true; });
    assert.equal(next, allowed);
    assert.equal(status, allowed ? undefined : 403);
  }
  check('127.0.0.1', {}, true);
  check('192.0.2.6', {}, false);
  check('127.0.0.1', { 'x-forwarded-for': '192.0.2.5, 192.0.2.6' }, false);
  check('127.0.0.1', { 'x-forwarded-proto': 'http' }, false);
  check('127.0.0.1', { 'x-factoryos-ingress': undefined }, false);
  check('127.0.0.1', { host: 'untrusted.invalid' }, false);
  assert.equal(trustLocalProxy('::ffff:127.0.0.1', 0), true);
  assert.equal(trustLocalProxy('::ffff:127.0.0.1', 1), false);
});
