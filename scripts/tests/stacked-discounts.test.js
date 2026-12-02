const assert = require('node:assert/strict');
const { test } = require('node:test');
const { response } = require('../../examples/discount-extension/stacked-discounts.json');
const checkoutSchema = require('../../spec/unreleased/json-schema/schema.agentic_checkout.json');

const sum = values => values.reduce((total, value) => total + value, 0);
const amount = (totals, type) => sum(totals.filter(total => total.type === type).map(total => total.amount));

function singleAmount(totals, type) {
  const matches = totals.filter(total => total.type === type);
  assert.equal(matches.length, 1, `Expected one ${type} total`);
  return matches[0].amount;
}

test('stacked discounts: line discounts match their allocations', () => {
  const allocatedByPath = new Map();
  for (const discount of response.discounts.applied) {
    if (!discount.allocations) continue;
    assert.equal(sum(discount.allocations.map(allocation => allocation.amount)), discount.amount);
    for (const allocation of discount.allocations) {
      allocatedByPath.set(allocation.path, (allocatedByPath.get(allocation.path) || 0) + allocation.amount);
    }
  }

  response.line_items.forEach((line, index) => {
    const target = `$.line_items[${index}]`;
    assert.equal(amount(line.totals, 'items_discount'), allocatedByPath.get(target) || 0, line.id);
    allocatedByPath.delete(target);
  });
  assert.equal(allocatedByPath.size, 0, 'All allocations in this example target existing line items');
});

test('stacked discounts: line subtotals are after item discounts', () => {
  const totalTypes = checkoutSchema.$defs.Total.properties.type.enum;
  for (const line of response.line_items) {
    for (const total of line.totals) {
      assert.ok(totalTypes.includes(total.type), `Unknown total type: ${total.type}`);
    }
    const base = singleAmount(line.totals, 'items_base_amount');
    const subtotal = singleAmount(line.totals, 'subtotal');
    assert.equal(base, line.unit_amount * line.quantity, line.id);
    assert.equal(subtotal, base - amount(line.totals, 'items_discount'), line.id);
    // This example has no line-level tax or fees.
    assert.equal(singleAmount(line.totals, 'total'), subtotal, line.id);
  }
});

test('stacked discounts: checkout item totals reconcile with the lines', () => {
  for (const type of ['items_base_amount', 'items_discount', 'subtotal']) {
    assert.equal(amount(response.totals, type), sum(response.line_items.map(line => amount(line.totals, type))), type);
  }
  assert.equal(singleAmount(response.totals, 'subtotal'),
    singleAmount(response.totals, 'items_base_amount') - amount(response.totals, 'items_discount'));
});

test('stacked discounts: the unallocated loyalty reward is an order discount', () => {
  const loyalty = response.discounts.applied.find(discount => discount.code === 'LOYALTY5');
  assert.ok(loyalty);
  assert.equal(loyalty.method, 'across');
  assert.equal(loyalty.allocations, undefined);
  assert.equal(amount(response.totals, 'discount'), loyalty.amount);
  assert.equal(amount(response.totals, 'items_discount') + amount(response.totals, 'discount'),
    sum(response.discounts.applied.map(discount => discount.amount)));
});

test('stacked discounts: the payable total subtracts the order discount once', () => {
  const expected = singleAmount(response.totals, 'subtotal')
    - amount(response.totals, 'discount')
    + amount(response.totals, 'fulfillment')
    + amount(response.totals, 'tax');
  assert.equal(singleAmount(response.totals, 'total'), expected);
  assert.equal(expected, 182809);
});
