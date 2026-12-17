## Optional retry_after on Error

Add an optional `retry_after` field (integer seconds) to every `Error` schema. It carries the same value as the `Retry-After` header, so clients on transports without HTTP headers, such as the MCP binding, can tell how long to wait before retrying `idempotency_in_flight`, `rate_limit_exceeded` or `service_unavailable` errors. Today `Error` sets `additionalProperties: false`, so servers cannot add this information themselves.

### Changes

- **Error**: Added optional `retry_after` (`integer`, `minimum: 0`) to the checkout, checkout webhook, delegate payment, delegate authentication and feed schemas. Cart uses the checkout `Error`.
- **RFCs**: Servers that send `Retry-After` SHOULD set `retry_after` to the same value (agentic checkout, delegate payment, delegate authentication).
- **MCP binding**: Documented `data.retry_after` as the MCP equivalent of `Retry-After`.

### Files Updated

- `spec/unreleased/openapi/openapi.agentic_checkout.yaml`
- `spec/unreleased/openapi/openapi.agentic_checkout_webhook.yaml`
- `spec/unreleased/openapi/openapi.delegate_authentication.yaml`
- `spec/unreleased/openapi/openapi.delegate_payment.yaml`
- `spec/unreleased/openapi/openapi.feed.yaml`
- `spec/unreleased/json-schema/schema.agentic_checkout.json`
- `spec/unreleased/json-schema/schema.delegate_authentication.json`
- `spec/unreleased/json-schema/schema.delegate_payment.json`
- `spec/unreleased/json-schema/schema.feed.json`
- `rfcs/rfc.agentic_checkout.md`
- `rfcs/rfc.delegate_payment.md`
- `rfcs/rfc.delegate_authentication.md`
- `docs/mcp-binding.md`

### Reference

- Issue: #<issue>
