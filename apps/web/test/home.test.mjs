import { test } from 'node:test';
import assert from 'node:assert/strict';
test('首页HTTP冒烟（指定WEB_TEST_URL时执行）', { skip: !process.env.WEB_TEST_URL }, async () => {
  const response = await fetch(process.env.WEB_TEST_URL);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /lang="zh-CN"/);
  assert.match(html, /让订单、生产与经营连接起来/);
  assert.match(html, /待开发/);
});
