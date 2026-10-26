const { test } = require('node:test');
const assert = require('node:assert/strict');
const { businessDate, BUSINESS_DEFAULTS } = require('../dist/index.js');
test('CNY与上海日界：UTC日界及夏令时不改变中国业务日期', () => {
  assert.equal(BUSINESS_DEFAULTS.baseCurrency, 'CNY');
  assert.equal(businessDate(new Date('2026-10-25T15:59:59Z')), '2026-10-25');
  assert.equal(businessDate(new Date('2026-10-25T16:00:00Z')), '2026-10-26');
  assert.equal(businessDate(new Date('2026-01-01T16:00:00Z')), '2026-01-02');
});
