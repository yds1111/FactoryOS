require('reflect-metadata');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Test } = require('@nestjs/testing');
const { AppModule, DatabaseService } = require('../src/app.module');

test('HTTP健康与就绪检查', async (t) => {
  let fail = false;
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(DatabaseService)
    .useValue({ $queryRaw: async () => { if (fail) throw new Error('secret connection details'); return [{ value: 1 }]; } })
    .compile();
  const app = module.createNestApplication();
  await app.listen(0, '127.0.0.1');
  t.after(() => app.close());
  const url = await app.getUrl();
  const health = await fetch(`${url}/health`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'ok', service: 'factoryos-api' });
  assert.equal((await fetch(`${url}/health/ready`)).status, 200);
  fail = true;
  const unavailable = await fetch(`${url}/health/ready`);
  assert.equal(unavailable.status, 503);
  assert.equal((await unavailable.text()).includes('secret'), false);
  assert.equal((await fetch(`${url}/missing`)).status, 404);
});
