## Reconcile stacked discount example totals

Correct the stacked discount example so line allocations and checkout totals
agree with the Discount Extension RFC's distinction between item and order
discounts.

### Changes
- Use `items_base_amount` for the pre-discount line amounts and `subtotal` for the post-item-discount amounts.
- Reflect only the SUMMER20 allocations in line-level `items_discount` amounts.
- Represent the unallocated LOYALTY5 reward as an order-level `discount`, preserving the final total of 182809 minor currency units.
- Document the calculation and run arithmetic regression tests in the existing comprehensive validation command.

### Files Updated
- `examples/discount-extension/stacked-discounts.json`
- `examples/discount-extension/README.md`
- `scripts/tests/stacked-discounts.test.js`
- `package.json`

### Reference
- Issue: #333
