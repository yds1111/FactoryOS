import { test } from 'node:test';
import assert from 'node:assert/strict';
test('首页HTTP冒烟（指定WEB_TEST_URL时执行）', { skip: !process.env.WEB_TEST_URL }, async () => {
  const response = await fetch(process.env.WEB_TEST_URL);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /lang="zh-CN"/);
  assert.match(html, /制造协同工作台/);
  assert.match(html, /常用入口/);
  assert.match(html, /搜索业务模块/);
  for (const path of ['/business', '/workplace', '/stock', '/production', '/account-help']) {
    assert.ok(html.includes(`href="${path}"`), path + ' 入口不可达');
  }
  const styles = [...html.matchAll(/href="([^"]+\.css)"/g)];
  assert.ok(styles.length > 0, '未提供生产环境样式');
  const css = await Promise.all(styles.map(async match => {
    const asset = await fetch(new URL(match[1], response.url));
    assert.equal(asset.status, 200);
    return asset.text();
  }));
  assert.ok(css.some(sheet => sheet.includes('.fo-workbench')), '未加载工作台样式');
});
