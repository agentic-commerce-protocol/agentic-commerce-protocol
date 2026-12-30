## Completion against the approved session (SEP #325)

`complete` charged the session as it was when the call arrived, not as the buyer approved it. Sellers that advertise `capabilities.session_revision` now let the completion carry the approved state and refuse it, without charging, when the session no longer matches.

### Changes

- **CheckoutSessionBase**: added optional `revision`, an opaque string that changes on any buyer-visible change
- **CheckoutSessionCompleteRequest**: added optional `expected_revision` and `approved_purchase`
- **ApprovedPurchase**: new; `amount`, `currency` (lowercase, `^[a-z]{3}$`), `line_items_hash` over `[line_items[].id, quantity, line_items[].totals[type=total].amount]`, serialized with RFC 8785 (JCS), in `line_items` array order
- **ApprovalConflictError** and **SessionChange**: new; the 409 body for `session_changed` and `purchase_changed`, with `param` required and tied to `code`; `SessionChange.from`/`to` take an amount or, for a change that moves no amount, the text shown
- **IdempotencyInFlightError**: new; `Error` narrowed to `idempotency_in_flight`, with `code` declared on the schema itself so discriminator-aware validators accept it
- **CompleteConflictError**: new; the `complete` 409 as one `oneOf` with a `code` discriminator, in both JSON Schema and OpenAPI; `Retry-After` kept on that 409
- **Capabilities**: added optional `session_revision`
- **RFC**: new §4.4.1 and §6.9 (`revision` does not change on a no-op write or on the move to `authentication_required`, and the approval survives the authentication step, which is signalled as a hold, not a decline, only when `authentication_metadata` can be returned, ends at the token's expiry, binds the credential, and is ended by a buyer-visible update; recorded `409`s of both codes are replayed; consent evidence held agent-side is informative; refusals are retained with both the approved and the recomputed values, and for `session_changed` both revisions, and response signatures are left to a separate SEP; §7 notes that the unsalted digest can reveal the basket and limits who receives it); §6.4 note (a new `Idempotency-Key` after either 409); conformance checklist line
- **RFC §4.1, §8**: `authentication_required` added to the status lists, matching §4.4 and the schema
- **MCP binding**: `data` carries `ApprovalConflictError` for the two conflict codes and validates against `CompleteConflictError`
- **Conformance cases**: `examples/unreleased/conformance.approved_completion.json` (7a and 7b cover an unchanged resend and the second 3DS `complete`; 7c, that the 3DS step is signalled as a hold, not a decline; 7d-7j, the edges of that hold and what follows it; 8a, the refusal record)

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
