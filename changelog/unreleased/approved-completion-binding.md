## Completion against the approved session (SEP #325)

`complete` charged the session as it was when the call arrived, not as the buyer approved it. Sellers that advertise `capabilities.session_revision` now let the completion carry the approved state and refuse it, without charging, when the session no longer matches.

### Changes

- **CheckoutSessionBase**: added optional `revision`, an opaque string that changes on any buyer-visible change
- **CheckoutSessionCompleteRequest**: added optional `expected_revision` and `approved_purchase`
- **ApprovedPurchase**: new; `amount`, `currency` (lowercase, `^[a-z]{3}$`), `line_items_hash` over `line_items[].totals[type=total].amount`
- **ApprovalConflictError** and **SessionChange**: new; the 409 body for `session_changed` and `purchase_changed`, with `param` required and tied to `code`
- **IdempotencyInFlightError**: new; `Error` narrowed to `idempotency_in_flight`, so the `complete` 409 is a `oneOf` with a `code` discriminator; `Retry-After` kept on that 409
- **Capabilities**: added optional `session_revision`
- **RFC**: new §4.4.1 and §6.9; §6.4 note (a new `Idempotency-Key` after either 409); conformance checklist line
- **MCP binding**: `data` carries `ApprovalConflictError` for the two conflict codes
- **Conformance cases**: `examples/unreleased/conformance.approved_completion.json`

### Benefits

- **What the buyer approved is what settles**: a changed session or a total the buyer never agreed to is refused without relying on the agent to notice
- **Backward compatible**: all fields optional; nothing changes unless the seller advertises the capability

### Files Updated

- `spec/unreleased/json-schema/schema.agentic_checkout.json`
- `spec/unreleased/openapi/openapi.agentic_checkout.yaml`
- `spec/unreleased/openrpc/openrpc.agentic_checkout.json`
- `examples/unreleased/examples.agentic_checkout.json`
- `examples/unreleased/conformance.approved_completion.json`
- `rfcs/rfc.agentic_checkout.md`
- `docs/mcp-binding.md`

### Reference

- Issue: #325
