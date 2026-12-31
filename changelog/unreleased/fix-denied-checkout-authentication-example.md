## Fix the denied 3DS checkout example

The standalone denial now matches the authentication result in the complete checkout request. It omits the optional `outcome_details` object because the example only supplied two of its four required fields.

### Files Updated

- `examples/2026-04-17/examples.agentic_checkout.json`
- `examples/unreleased/examples.agentic_checkout.json`
