## Resolve checkout references in the cart and discount schemas

Registering schema bundles by their declared `$id` left six definitions
unable to resolve their checkout references.

### Changes

- Point the cart and discount references at the existing checkout bundle ID.
- Compile each unreleased definition after registering all bundles in one Ajv 2020 instance.

### Files Updated

- `spec/unreleased/json-schema/schema.cart.json`
- `spec/unreleased/json-schema/schema.discount.json`
- `scripts/validate-consistency.js`
- `scripts/README.md`

### Reference

- Issue #348
