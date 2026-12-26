## Fix invalid model examples in unreleased agentic checkout spec

The `IntentTrace`, `CancelSessionRequest`, `EstimatedDelivery`, `OrderConfirmation`, and `SupportInfo` examples did not validate against their own schemas: `reason_code` values outside the enum, date-only values for `date-time` fields, and example fields (`order_id`, `order_number`, `confirmation_url`, `url`) that the schemas do not declare under `additionalProperties: false`.

### Changes
- `IntentTrace` / `CancelSessionRequest` examples use `reason_code: other`
- `EstimatedDelivery` example uses RFC 3339 `date-time` values
- `OrderConfirmation` example uses `confirmation_number`, `confirmation_email_sent`, and `receipt_url`
- `SupportInfo` example uses `help_center_url`

### Files Updated
- `spec/unreleased/json-schema/schema.agentic_checkout.json`
- `spec/unreleased/openapi/openapi.agentic_checkout.yaml`
