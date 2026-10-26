const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PRODUCT_NAME } = require('../dist/index.js');
test('共享产品名称', () => assert.equal(PRODUCT_NAME, 'FactoryOS'));
