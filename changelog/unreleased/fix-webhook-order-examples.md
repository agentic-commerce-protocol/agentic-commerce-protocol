## Fix webhook order examples to use `adjustments[]`

The `webhook_order_create_event` and `webhook_order_update_event` examples still carried the legacy `refunds[]` field, which the Orders RFC (§6.2) and the webhook spec's migration notes say was removed in favor of `adjustments[]`. `EventDataOrder` composes `Order`, which has `additionalProperties: false` and requires `id`, so both examples failed validation against the unreleased schema. The RFC's migration sentence also named `type: "store_credit"`, which the `Adjustment.type` description says `credit` replaces.

### Changes
- Removed `refunds[]` from both webhook examples and added the required `id` (`ord_abc123`, the order created by `complete_checkout_session_response`), with the matching `permalink_url`
- Expressed the update event's refund of `100` as an `adjustments[]` entry with `type: "refund"`
- Changed `store_credit` to `credit` in the RFC's migration guidance

### Files Updated
- `examples/unreleased/examples.agentic_checkout.json`
- `rfcs/rfc.orders.md`
