## Optional retry_after on Error (SEP #344)

Add an optional `retry_after` field (integer seconds) to every `Error` schema. It carries the same value as the `Retry-After` header, so clients on bindings without HTTP headers, such as MCP, can tell how long to wait before retrying. `Error` sets `additionalProperties: false`, so servers could not add this themselves.

### Changes

- **Error**: Added optional `retry_after` (`integer`, `minimum: 0`) to the checkout, checkout webhook, delegate payment, delegate authentication and feed schemas. Cart uses the checkout `Error`.
- **RFCs**: A server that sends `Retry-After` SHOULD also set `retry_after` to the same value. If both are present, clients SHOULD use the header (agentic checkout §6.4, delegate payment §5.4). Change log lines added to the checkout, delegate payment and delegate authentication RFCs.
- **Examples**: The `idempotency_in_flight` examples for checkout and delegate payment (examples files and OpenAPI response examples) carry `retry_after: 1`.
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
- `examples/unreleased/examples.agentic_checkout.json`
- `examples/unreleased/examples.delegate_payment.json`
- `rfcs/rfc.agentic_checkout.md`
- `rfcs/rfc.delegate_payment.md`
- `rfcs/rfc.delegate_authentication.md`
- `docs/mcp-binding.md`

### Reference

- SEP: #344
- PR: #345
