## Name the two reasons a cancel is refused

A cancel that comes too late answers `405`, both when the session was completed and when it was canceled before. For an agent these are opposites: in the first case the buyer has an order, in the second there is none.

### Changes
- `405` on cancel: two well-known `code` values, `session_completed` and `session_canceled`
- `complete` on a `canceled` session: written down that it creates no order, also when the request was sent before the cancel

### Files Updated
- `rfcs/rfc.agentic_checkout.md`
- `spec/unreleased/openapi/openapi.agentic_checkout.yaml`
- `examples/unreleased/examples.agentic_checkout.json`

### Reference
- Issue: #350
