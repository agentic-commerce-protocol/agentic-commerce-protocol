## Require Idempotency-Key for MCP tools that change state

The REST binding requires an `Idempotency-Key` header on every POST (SEP #120). The MCP binding maps that header to `meta.idempotency_key` but left it optional for all five checkout tools, so a generated MCP client could retry `complete_checkout_session` without a key.

### Changes

- **OpenRPC**: Added `mutation_meta`, which is `meta` with `idempotency_key` required and limited to 1 to 255 characters, the same limits as the REST `Idempotency-Key` header. `create_checkout_session`, `update_checkout_session`, `complete_checkout_session` and `cancel_checkout_session` now use it. `get_checkout_session` keeps `meta`, where the key stays optional and its validation is unchanged.
- **MCP binding doc**: The header table marks `meta.idempotency_key` as conditional, required for the four tools that change state.
- **MCP binding doc**: The error type table drops `request_not_idempotent`, which SEP #120 removed, and a new Idempotency Errors section lists the SEP #120 codes under `invalid_request`, with the recovery action for each code taken from `data.code`.
- **MCP binding doc**: A mutation without `meta.idempotency_key` may be rejected during tool input validation, as JSON-RPC `-32602` or as a tool result with `isError: true`, depending on the MCP SDK. A client that knows it omitted the key can apply the `idempotency_key_required` recovery. Other input validation errors do not imply an idempotency failure. The doc also notes that the binding has no field for `Retry-After` or `Idempotent-Replayed`.
- **Examples**: The update and cancel request examples now carry `idempotency_key`.
- **Validation**: `scripts/validate-consistency.js` checks that the four tools require the `meta` parameter, reject a null or non-object `meta`, `meta` without `api_version`, and a missing, null, non-string, empty or 256-character key, and accept 1 and 255 characters. It checks that `get_checkout_session` accepts `meta` without the key, that each of the five tools has a request example, and that every MCP request example satisfies its tool's `meta` schema. The check fails when the OpenRPC spec, the examples file or a tool's `meta` schema is missing, instead of skipping.

### Files Updated

- `spec/unreleased/openrpc/openrpc.agentic_checkout.json`
- `docs/mcp-binding.md`
- `examples/unreleased/examples.mcp.agentic_checkout.json`
- `scripts/validate-consistency.js`

### Reference

- Issue: #295
- Builds on: #296
