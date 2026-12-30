# RFC: Agentic Checkout — Merchant REST API

**Status:** Draft  
**Version:** 2026-01-16  
**Scope:** Checkout session lifecycle and webhook integration

This RFC defines the **Agentic Checkout Specification (ACS)**, a standardized REST API contract that merchants SHOULD implement to support experiences across agent platforms.

The merchant remains the **system of record** for all orders, payments, taxes, and compliance.  
This specification ensures that:

- Orders are processed entirely on the merchant’s existing commerce stack.
- Payment authorization and settlement continue to occur via the merchant’s PSP.

---

## 1. Scope & Goals

- Provide a **stable, versioned** API surface (`API-Version: 2026-01-16`) that ChatGPT calls to create, update, retrieve, complete, and cancel checkout sessions.
- Ensure ChatGPT renders an **authoritative cart state** on every response.
- Keep **payments on merchant rails**; optional delegated payments are covered separately.
- Support **safe retries** via idempotency and **strong security** via authentication and request signing.

**Out of scope:** PSP authorization/capture semantics, returns/exchanges workflows, tax configuration, fraud modeling details.

### 1.1 Normative Language

The key words **MUST**, **MUST NOT**, **SHOULD**, **MAY** follow RFC 2119/8174.

---

## 2. Protocol Phases

### 2.1 Initialization

- **Versioning:** Client (ChatGPT) **MUST** send `API-Version`. Server **MUST** validate support (e.g., `2026-01-16`).
  - When rejecting a request due to missing or unsupported `API-Version` header, servers **SHOULD** return HTTP `400 Bad Request` with a `supported_versions` array listing all versions the server accepts. Servers **MAY** use `unsupported_api_version` or `missing_api_version` as well-known `code` values.
- **Identity/Signing:** Server **SHOULD** publish acceptable signature algorithms out‑of‑band; client **SHOULD** sign requests (`Signature`) over canonical JSON with an accompanying `Timestamp` (RFC 3339).
- **Capabilities:** Merchant **SHOULD** document accepted payment methods (e.g., `card`) and fulfillment types (`shipping`, `digital`).

### 2.2 Session Lifecycle

1. **Create** — `POST /checkout_sessions` initializes a session from items and optional buyer/address.
2. **Update** — `POST /checkout_sessions/{id}` applies changes (items, address, fulfillment option).
3. **Retrieve** — `GET /checkout_sessions/{id}` returns latest authoritative state.
4. **Complete** — `POST /checkout_sessions/{id}/complete` finalizes with a payment method and **MUST** create an order.
5. **Cancel** — `POST /checkout_sessions/{id}/cancel` cancels if the session is not yet completed/canceled.

### 2.3 Webhooks (Separate Spec)

Order lifecycle updates (`order_create`, `order_update`) **MUST** be emitted to the application’s webhook receiver (see **Agentic Checkout Webhooks API** RFC/OAS).

---

## 3. HTTP Interface

### 3.1 Common Requirements

All endpoints **MUST** use HTTPS and return JSON. Amounts **MUST** be integers in minor units.

**Request Headers (sent by ChatGPT unless noted):**

- `Authorization: Bearer <token>` (**REQUIRED**)
- `Content-Type: application/json` (**REQUIRED** on requests with body)
- `Accept-Language: <locale>` (e.g., `en-US`) (**RECOMMENDED**)
- `User-Agent: <string>` (**RECOMMENDED**)
- `Idempotency-Key: <string>` (**REQUIRED** on all POST requests; opaque string, max 255 characters, UUID v4 recommended)
- `Request-Id: <string>` (**RECOMMENDED**)
- `Signature: <base64url>` (**RECOMMENDED**)
- `Timestamp: <RFC3339>` (**RECOMMENDED**)
- `API-Version: 2026-01-16` (**REQUIRED**)

**Response Headers:**

- `Idempotency-Key` — echo on all POST responses
- `Request-Id` — echo if provided

**Error Shape (flat):**

```json
{
  "type": "invalid_request",
  "code": "invalid",
  "message": "Description",
  "param": "$.line_items[0].quantity"
}
```

Where `type` ∈ `invalid_request | processing_error | service_unavailable`. `param` is an RFC 9535 JSONPath (optional).

---

## 4. Endpoints

### 4.1 Create Session

`POST /checkout_sessions` → **201 Created**

**Request body (subset):**

```json
{
  "items": [{ "id": "item_123", "quantity": 1 }],
  "buyer": {
    "first_name": "John",
    "last_name": "Smith",
    "email": "john@example.com"
  },
  "fulfillment_details": {
    "name": "John Smith",
    "phone_number": "15551234567",
    "email": "john@example.com",
    "address": {
      "name": "John Smith",
      "line_one": "1234 Chat Road",
      "line_two": "",
      "city": "San Francisco",
      "state": "CA",
      "country": "US",
      "postal_code": "94102"
    }
  }
}
```

**Response body (authoritative cart):**

- `id` (string)
- `capabilities.payment.handlers` (array of **PaymentHandler** objects with handler config, PSP, and requirements)
- `status`: `not_ready_for_payment | ready_for_payment | authentication_required | completed | canceled | in_progress`
- `currency` (ISO 4217, e.g., `usd`)
- `line_items[]` with `base_amount`, `discount`, `subtotal`, `tax`, `total` (all **integers**)
- `fulfillment_details` (with `name`, `phone`, `email`, and nested `address`)
- `fulfillment_options[]` (shipping/digital) with integer costs and optional delivery windows
- `selected_fulfillment_options[]` (array of selected options with type and item mappings)
- `totals[]` each with integer `amount`
- `messages[]` (`info` / `error` entries)
- `links[]` policy URLs
- `authentication_metadata` (optional seller-provided metadata required for 3D Secure flows)
- `order` (on complete, with `id`, `checkout_session_id`, `permalink_url`)

### 4.2 Update Session

`POST /checkout_sessions/{checkout_session_id}` → **200 OK**  
Body may include `items`, `fulfillment_details`, or `selected_fulfillment_options`. Response returns full authoritative state as in **Create**.

### 4.3 Retrieve Session

`GET /checkout_sessions/{checkout_session_id}` → **200 OK** (or **404** if not found)  
Returns the full authoritative session state.

### 4.4 Complete Session

`POST /checkout_sessions/{checkout_session_id}/complete` → **200 OK** on success  
Body includes `payment_data` (e.g., delegated token + optional billing address) and optional `buyer`, and conditional `authentication_result`. 
Response **MUST** include `status: completed` and an `order` with `id`, `checkout_session_id`, and `permalink_url`.

Authentication flows and additional fields:
- Server MUST set `session.status` to `authentication_required` when authentication (e.g., 3DS) is required.
- When status is `authentication_required`, the client MUST attempt authentication using the provided metadata and MUST return the `authentication_result` in the `POST /complete` request body, regardless of the authentication outcome.

If a client calls `POST .../complete` while `session.status` is `authentication_required` and does not include `authentication_result`:
- Server MUST return a 4XX error.
- Server MUST set type to `invalid_request`, code to `requires_3ds`, and param to `$.authentication_result`.

#### 4.4.1 Completion against the approved session

`complete` charges the session as it is when the call arrives. This section lets the request carry the state the buyer approved, so the seller can refuse a completion that no longer matches it. Sellers advertise support with `capabilities.session_revision: true`; agents **MUST NOT** rely on the checks below unless the seller advertises it. See SEP #325.

**Session revision**

- A seller that advertises `session_revision` **MUST** include `revision`, an opaque string, in every checkout session response (create, update, retrieve, complete).
- The seller **MUST** change `revision` whenever any buyer-visible part of the session changes. That includes `line_items`, `totals`, the selected fulfillment option and its totals, `currency` and `fulfillment_details` that affect totals, and also changes that move no amount: the shipping address in `fulfillment_details`, which line items each selected fulfillment option covers (`selected_fulfillment_options[].item_ids`), `line_items[].disclosures`, `marketplace_seller_details`, the selected option's delivery window (`earliest_delivery_time`, `latest_delivery_time`), `links[]` shown to the buyer such as `return_policy`, and `locale`, the language the terms are shown in. This list is a floor; the rule is any buyer-visible change. The seller **MAY** change it for other changes, but **MUST NOT** change it on a write that leaves the session as it was (such as `fulfillment_details` re-sent unchanged), or when `complete` moves the session to `authentication_required` (§4.4), so the second `complete` of a 3DS flow can carry the approved revision.
- Agents **MUST** treat `revision` as opaque and **MUST NOT** construct one.

**Expected revision**

- Agents **SHOULD** send `expected_revision` set to the `revision` of the session state the buyer approved.
- When `expected_revision` is present, the seller **MUST NOT** charge or create an order unless the session's current `revision` equals it after applying every update carried in the same request (for example `fulfillment_details`). Otherwise it **MUST** respond `409` with `type: "invalid_request"`, `code: "session_changed"`, `param: "$.expected_revision"`, and **SHOULD** include the current session in `session` so the agent can show it to the buyer again.
- A `complete` that carries a buyer-visible change therefore gets `409 session_changed`, because the buyer has not seen the result. Buyer-visible changes go through `update` before the buyer approves.
- A `complete` that is refused or declined (a `409`, a 4XX error, a decline, or `requires_3ds`) leaves the session as it was: the seller checks the session as it would be after the updates the request carries, and keeps none of them when it refuses. A session on hold stays on hold, unless the issuer declined the `complete` that carries `authentication_result` (below): a later `complete` with `authentication_result` and an approval that matches the session can still finish the authentication under way.
- When the change moves no amount, the returned session's `messages` **SHOULD** include one with `resolution: "requires_buyer_review"` and `param` pointing at the changed field.
- The `409` body **MAY** include `changes`, an array of `{field, from, to, reason}` written by the seller to say what moved: amounts in integer minor units, and for a change that moves no amount, the text as shown to the buyer, so the agent can show what changed before asking again. It is informative only: the agent **MUST NOT** use it to compute or approve an amount.

**Approved purchase**

- `approved_purchase` carries `amount` and `currency` (the total the buyer will be charged, including line items, fulfillment, tax and fees; a partial amount is not allowed) and `line_items_hash`: lowercase hex SHA-256 over the UTF-8 bytes of the JSON array `[[id, quantity, total], ...]` serialized with RFC 8785 (JCS), one entry per element of `line_items`, in `line_items` array order. `id` is `line_items[].id`, not `item.id`. `total` is `line_items[].totals[type=total].amount`, in integer minor units, not `subtotal`. `currency` is the session's lowercase ISO 4217 code (`^[a-z]{3}$`).
- The seller **MUST** recompute the same digest from the session it is about to charge (after applying every update in the same request) and **MUST** refuse unless it matches, with `409`, `code: "purchase_changed"`, `param: "$.approved_purchase"`.
- The digest binds the amount, the currency and `[id, quantity, total]` per line item, and nothing else. A match is not evidence that any other term is unchanged; that is what `expected_revision` is for.
- Where the buyer's consent is captured outside the agent (a mandate amount, a human confirmation step), the agent **MUST** populate `approved_purchase` from that consent, not from a total it computed itself.

**Both checks**

- The seller checks `expected_revision` first, then `approved_purchase`. When both fail, the response is `409 session_changed`.
- `param` is **REQUIRED** in both `409` bodies, with the value given above for its `code`.
- After either `409`, the agent **MUST** send the re-approved `complete` with a new `Idempotency-Key`: the stored `409` is bound to the old key, and the same key with a new body is `422 idempotency_conflict` (§6.2).
- A `409 session_changed` or `409 purchase_changed` **MUST NOT** charge, and **MUST NOT** consume or extend the delegated token: a re-approval runs on the original token's `expires_at`, and past it a new token has to be issued.
- Retries, recorded outcomes and retention of the approved snapshot are in §6.9.

**Authentication step**

- An authentication step is not a change to the approved state. When `complete` needs issuer authentication and the seller can return `authentication_metadata`, the seller **MUST** signal it by moving the session to `authentication_required` (§4.4), not with a decline such as `payment_declined`, and the `expected_revision` and `approved_purchase` sent with the first `complete` stay valid for the `complete` that carries `authentication_result`. A decline tells the agent the buyer has to act again; the hold tells it to authenticate and retry the same approval.
- When the seller cannot return `authentication_metadata` (for example, its processor reports the challenge only as a decline code), the agent has nothing to authenticate with: the seller **MUST NOT** move the session to `authentication_required`, and declines instead.
- The hold does not extend the approval. It ends at the delegated token's `expires_at`, or earlier at the expiry of any mandate the approval rests on; past that, the `complete` with `authentication_result` is refused without charging, and the buyer approves again. A decline of the `complete` that carries `authentication_result` also ends the hold. When the hold ends, the session leaves `authentication_required` without changing `revision`, and a `complete` with a new credential is handled as a first `complete`.
- `authentication_result` authenticates the credential of the first `complete`. The `complete` that carries it **MUST** use the same `payment_data.instrument.credential`; the seller **MUST** refuse a different one with a 4XX `invalid_request` error, `param: "$.payment_data.instrument.credential"`, and **MUST NOT** charge.
- While the session is held, a `complete` without `authentication_result` gets `requires_3ds` (§4.4) whatever else it carries, and **MUST NOT** create an order. A retry of the first `complete` with the same `Idempotency-Key` and body is a replay, not a new `complete`: it returns the recorded response, `authentication_metadata` included (§6.3).
- An `update` that changes a buyer-visible part of the session ends the hold: the session leaves `authentication_required`, `revision` changes, and a `complete` carrying the earlier approval gets `409 session_changed`. An `update` that leaves the session as it was keeps the hold.
- If the issuer asks for authentication again after an `authentication_result`, the seller **SHOULD** decline rather than return `authentication_required` a second time for the same approval, so the flow cannot loop.

### 4.5 Cancel Session

`POST /checkout_sessions/{checkout_session_id}/cancel` → **200 OK** when canceled, **405** if already `completed` or `canceled`.

---

## 5. Data Model (authoritative extract)

- **Item**: `id` (string), `quantity` (int ≥ 1)
- **LineItem**: `id`, `item`, `base_amount`, `discount`, `subtotal`, `tax`, `total` (**int**), `name?` (string), `description?` (string), `images?` (array of URI strings), `unit_amount?` (**int**), `disclosures?` (array of **Disclosure**), `custom_attributes?` (array of **CustomAttribute**), `marketplace_seller_details?` (**MarketplaceSellerDetails**)
- **Disclosure**: `type` (`disclaimer`), `content_type` (`plain | markdown`), `content` (string)
- **CustomAttribute**: `display_name` (string), `value` (string)
- **MarketplaceSellerDetails**: `name` (string)
- **Total**: `type` (`items_base_amount | items_discount | subtotal | discount | fulfillment | tax | fee | total`), `display_text`, `amount` (**int**), `description?` (optional string for fees)
- **Address**: `name`, `line_one`, `line_two?`, `city`, `state`, `country`, `postal_code`
- **FulfillmentDetails**: `name?`, `phone?`, `email?`, `address?` (nested Address object)
- **FulfillmentOption (shipping)**: `id`, `title`, `description?`, `carrier?`, `earliest_delivery_time?`, `latest_delivery_time?`, `totals` (array of **Total**)
- **FulfillmentOption (digital)**: `id`, `title`, `description?`, `totals` (array of **Total**)
- **FulfillmentOption (pickup)**: `id`, `title`, `description?`, `location`, `pickup_type?`, `ready_by?`, `pickup_by?`, `totals` (array of **Total**)
- **FulfillmentOption (local_delivery)**: `id`, `title`, `description?`, `delivery_window?`, `service_area?`, `totals` (array of **Total**)
- **SelectedFulfillmentOption**: `type` (`shipping|digital|pickup|local_delivery`), `option_id`, `item_ids[]` (simple object mapping fulfillment option to items)
- **PaymentHandler**: `id`, `name`, `version`, `spec`, `requires_delegate_payment`, `requires_pci_compliance`, `psp`, `config_schema`, `instrument_schemas[]`, `config` (handler-specific configuration)
- **PaymentData**: `handler_id`, `instrument` (with `type` and `credential`), `billing_address?`
- **Order**: `id`, `checkout_session_id`, `permalink_url`
- **Message (info)**: `type: "info"`, `severity?`, `resolution?`, `param?`, `content_type: "plain"|"markdown"`, `content`
- **Message (warning)**: `type: "warning"`, `code`, `severity?`, `resolution?`, `param?`, `content_type`, `content`
- **Message (error)**: `type: "error"`, `code` (`missing|invalid|out_of_stock|payment_declined|requires_sign_in|requires_3ds|intervention_required` and others — see full enum in OpenAPI/JSON Schema), `severity?`, `resolution?`, `param?`, `content_type`, `content`

Message resolution values:
- `resolution` (optional): Declares who resolves this message. Values:
  - `recoverable`: Agent can fix via API (e.g., retry with different parameters)
  - `requires_buyer_input`: Buyer must provide information the API cannot collect programmatically
  - `requires_buyer_review`: Buyer must authorize before order placement (policy, regulatory, or entitlement rules)

Intervention-related error codes:
- `intervention_required`: Returned as a session message when the session requires an intervention that the agent cannot handle. The merchant declares required interventions via `capabilities.interventions.required` and `enforcement` on the session response. If the agent's declared `capabilities.interventions.supported` does not include a required type and `enforcement` is `always`, the merchant **SHOULD** include a message with `code: "intervention_required"`. This is distinct from `requires_3ds`, which is returned when the agent calls `complete_checkout_session` without `authentication_result` while the session is in `authentication_required` state.

### 5.1 Markdown Content Specification

When `content_type` is `"markdown"` on Disclosure, MessageInfo, MessageWarning, or MessageError, the `content` field:

- **MUST** conform to [CommonMark version 0.31.2](https://spec.commonmark.org/0.31.2/).
- **MUST NOT** contain [raw HTML elements](https://spec.commonmark.org/0.31.2/#raw-html) (e.g., `<script>`, `<div>`, `<img>`, `<iframe>`).

**Shared responsibility model:**

- **Sellers** MUST author CommonMark-compliant markdown without raw HTML.
- **Servers** MUST validate inbound markdown and reject content containing raw HTML.
- **Agents** MUST render markdown using a CommonMark-compliant parser with raw HTML output disabled or sanitized.

When `content_type` is `"plain"`, the `content` field is plain text with no formatting semantics.

- **Link**: `type` (`terms_of_use|privacy_policy|return_policy`), `url`
- **Total**: `type`, `display_text`, `amount` (**int**), `description?`

3D Secure / Authentication-specific types:
- **AuthenticationMetadata**:
  - `acquirer_details` (object): `acquirer_bin`, `acquirer_country`, `acquirer_merchant_id`, `merchant_name`, `requestor_id?`.
  - `directory_server`: enum `american_express` | `mastercard` | `visa`.
  - `flow_preference?` (object): `type` ("challenge" | "frictionless"), `challenge?` (object), `frictionless?` (object).
- **AuthenticationResult**: `outcome` (enum), `outcome_details?` (object containing `three_ds_cryptogram`, `electronic_commerce_indicator`, `transaction_id`, `version`).

All money fields are **integers (minor units)**.

---

## 6. Idempotency, Retries & Concurrency

> Canonical reference for ACP idempotency. Supersedes prior idempotency rules where they conflict. See SEP #120.

### 6.1 Idempotency-Key Requirement

- Clients **MUST** include an `Idempotency-Key` header on **every POST** request (create, update, complete, cancel).
- The key is an **opaque string**, max **255 characters**; UUID v4 is **RECOMMENDED**.
- Servers **MUST** scope keys to the **authenticated identity + endpoint path**; the same key on different endpoints is treated independently.
- A POST request **without** an `Idempotency-Key` header **MUST** be rejected with:
  ```json
  {
    "type": "invalid_request",
    "code": "idempotency_key_required",
    "message": "Idempotency-Key header is required on all POST requests"
  }
  ```
  HTTP status: **400 Bad Request**.

### 6.2 Request Equivalence

- Equivalence is determined by **semantic JSON equality of the request body only**; headers are excluded.
- Servers **MUST** treat the following as equivalent:
  | Variation | Equivalent? |
  |---|---|
  | Different key ordering | Yes |
  | `null` value vs absent key | **Different** — `null` means "clear this field"; absent means "do not modify" |
  | Trailing zeros in numbers (`1.0` vs `1`) | Yes |
  | Array element ordering | **No** — arrays are order-sensitive |
- Monetary values **SHOULD** use **string** or **integer-cent** representations to avoid floating-point ambiguity.
- _Informative:_ Servers **MAY** implement comparison via RFC 8785 (JCS) canonicalization + SHA-256 fingerprint.

### 6.3 Replay Behavior

- Same key + **identical** body → server **MUST** return the **original response** with the **same HTTP status code**.
- The replayed response **SHOULD** include the header `Idempotent-Replayed: true`.
- **Update endpoints** (`POST /checkout_sessions/{id}`) follow the same replay semantics as create: same key + same body returns the stored response.
- Servers **MUST NOT** re-execute side effects (e.g., payment capture, inventory reservation) on replay.

### 6.4 Error Responses

All idempotency errors use `type: "invalid_request"` and the following codes:

| Scenario | HTTP | `code` | Retryable? |
|---|---|---|---|
| Missing `Idempotency-Key` header | 400 | `idempotency_key_required` | Yes (add header) |
| Same key, different body | 422 | `idempotency_conflict` | **No** (permanent) |
| Same key, original request still in flight | 409 | `idempotency_in_flight` | Yes (honor `Retry-After`) |

Completion against the approved session (§4.4.1) adds two `409` codes on `complete` that are not idempotency errors: `session_changed` and `purchase_changed`. They are not retryable with the same body; the buyer approves the current session again, and the next `complete` **MUST** use a new `Idempotency-Key`. `Retry-After` is sent with `idempotency_in_flight` only.

- **422 — payload mismatch** example:
  ```json
  {
    "type": "invalid_request",
    "code": "idempotency_conflict",
    "message": "Idempotency-Key has already been used with a different request body"
  }
  ```
- **409 — in-flight collision** example:
  ```json
  {
    "type": "invalid_request",
    "code": "idempotency_in_flight",
    "message": "A request with this Idempotency-Key is currently being processed"
  }
  ```
  Servers **SHOULD** include a `Retry-After` header (in seconds).

### 6.5 Server Error Caching

- Responses with HTTP **5xx** status codes **MUST NOT** be cached against the idempotency key.
- A retry with the same key after a 5xx **MUST** be processed as a **fresh request**.

### 6.6 Key Retention

- Servers **MUST** retain idempotency key → response mappings for **at least 24 hours**.
- After expiry, a reused key is treated as a **new request** (no error).

### 6.7 Extension Fields

- When an ACP extension is active, extension-defined fields in the request body **MUST** participate in body comparison (§6.2).

### 6.8 Implementation Guidance (informative)

- **Gateway / middleware pattern:** Idempotency logic is **RECOMMENDED** to live in a middleware layer in front of business logic, so all endpoints gain consistent behavior.
- **Atomic transaction boundaries:** The idempotency key record and the business operation **SHOULD** be committed in the **same ACID transaction** to prevent ghost keys (key stored, operation failed) or lost keys (operation succeeded, key not stored).
- **Recovery points:** When an operation triggers foreign state mutations (e.g., PSP authorization), servers **SHOULD** implement recovery-point semantics — record intermediate state so that retries can resume rather than restart.
- **SDK serialization:** Because `null` and absent are semantically distinct (§6.2), SDK authors **SHOULD** ensure their serializers preserve the distinction. Clients **MUST** only include `null` when they intend to clear a field, and **MUST** omit the key when they intend to leave the field unchanged.

### 6.9 Completion with an approved purchase

Applies when the request carries `expected_revision` or `approved_purchase` (§4.4.1).

- Both fields are part of the request body for §6.2. The same key with a different `approved_purchase` **MUST** be rejected as `422 idempotency_conflict`.
- Once a completion has a recorded outcome, a retry with the same key and body **MUST** return it (the order, or the recorded `409 session_changed` or `409 purchase_changed`, §6.3) without running the checks again and without charging again. The checks run once, on the attempt whose outcome is recorded.
- The seller **MUST** store, with that recorded outcome, the `approved_purchase` digest it checked, and compare a retry's `approved_purchase` with the stored digest, not with the current session.
- The delegated token's `expires_at` is evaluated at commit: a recorded outcome is returned even if the token has expired since. `expires_at` is compared, as issued, with the clock of the party that commits the charge (the PSP, for the delegated token). Checks by anyone else on their own clock are advisory: they may hold a request back, but **MUST NOT** record or report it as the token having expired.
- Retention: the seller **SHOULD** retain the approved snapshot in recomputable form for at least the longest of the rail's full dispute lifecycle (response stages included) and any statutory claim period that applies to the buyer. The snapshot holds what the seller receives and serves: the revision the buyer approved, the `approved_purchase` it checked, and the disclosures and policy text as shown, in the language shown, or their digest with the original bytes retrievable.
- Refusals: the seller **SHOULD** retain each `409 session_changed` or `409 purchase_changed` under this section for the same period, with the `approved_purchase` it received, the amount, currency and `line_items_hash` it recomputed from the session it would have charged, the code returned, for `session_changed` the `expected_revision` it received (if any) and the `revision` the session held, and the fact that nothing was charged. A dispute can turn on a charge that was refused as much as on one that was made.
- _Informative:_ a seller signature over the approved snapshot or the refusal record would let a third party check it without trusting the seller's log. This SEP defines no response signature: one would apply to every ACP response, not only to `complete`, and belongs in its own SEP.
- _Informative:_ a reference to the buyer's consent (a mandate or confirmation id, or its hash) and a commitment to the digest made at approval time are held on the buyer/agent side, or appended to an append-only log whose inclusion proof travels with the record. This SEP defines no field that carries them on `complete`.
- A check against the snapshot has three outcomes: matched, mismatched, and could not be checked. A missing record or input is the third, never a pass.
- Conformance cases: `examples/unreleased/conformance.approved_completion.json`.

---

## 7. Security Considerations

- **Authentication:** `Authorization: Bearer <token>` **REQUIRED**.
- **Integrity & Freshness:** `Signature` over canonical JSON and `Timestamp` **SHOULD** be verified with a bounded clock‑skew window.
- **PCI/PII:** Do not log full PAN/CVC; redact addresses as required by policy. TLS 1.3 **MUST** be used.
- **Approved-purchase digest:** `line_items_hash` is unsalted. Over a small catalog, anyone who holds it can test candidate baskets and learn what was bought. The seller and the agent **SHOULD** share the digest, the approved snapshot and the refusal records only with the parties to a dispute.
- **Webhooks:** Verify HMAC (`Merchant-Signature`) on webhook calls (see separate Webhooks RFC/OAS).

---

## 8. Validation Rules (non‑exhaustive)

- `currency` is ISO‑4217 (lowercase recommended, e.g., `usd`).
- All monetary amounts are **integers** (minor units).
- `status` ∈ `not_ready_for_payment | ready_for_payment | authentication_required | completed | canceled | in_progress`.
- At least one `Total` with `type: "total"` **SHOULD** be present when calculable.
- `selected_fulfillment_options[].option_id` **MUST** match an element of `fulfillment_options` when set.
- `messages[].param` **SHOULD** be an RFC 9535 JSONPath when applicable.
- When status is `authentication_required`, the session response MUST include `authentication_metadata`.

---

## 9. Examples (minor units)

### 9.1 Create — Request

```json
{
  "items": [{ "id": "item_456", "quantity": 1 }],
  "fulfillment_details": {
    "name": "test",
    "phone_number": "15551234567",
    "email": "test@example.com",
    "address": {
      "name": "test",
      "line_one": "1234 Chat Road",
      "line_two": "",
      "city": "San Francisco",
      "state": "CA",
      "country": "US",
      "postal_code": "94131"
    }
  }
}
```

### 9.2 Create — Response (201)

```json
{
  "id": "checkout_session_123",
  "payment": {
    "handlers": [
      {
        "id": "card_tokenized",
        "name": "dev.acp.tokenized.card",
        "version": "2026-01-22",
        "spec": "https://acp.dev/handlers/tokenized.card",
        "requires_delegate_payment": true,
        "requires_pci_compliance": false,
        "psp": "stripe",
        "config_schema": "https://acp.dev/schemas/handlers/tokenized.card/config.json",
        "instrument_schemas": ["https://acp.dev/schemas/handlers/tokenized.card/instrument.json"],
        "config": {
          "merchant_id": "acct_1234567890",
          "psp": "stripe",
          "accepted_brands": ["visa", "mastercard", "amex", "discover"],
          "supports_3ds": true,
          "environment": "production"
        }
      }
    ]
  },
  "status": "ready_for_payment",
  "currency": "usd",
  "line_items": [
    {
      "id": "line_item_456",
      "item": { "id": "item_456", "quantity": 1 },
      "base_amount": 300,
      "discount": 0,
      "subtotal": 300,
      "tax": 30,
      "total": 330
    }
  ],
  "fulfillment_details": {
    "name": "test",
    "phone_number": "15551234567",
    "email": "test@example.com",
    "address": {
      "name": "test",
      "line_one": "1234 Chat Road",
      "line_two": "",
      "city": "San Francisco",
      "state": "CA",
      "country": "US",
      "postal_code": "94131"
    }
  },
  "selected_fulfillment_options": [
    {
      "type": "shipping",
      "option_id": "fulfillment_option_123",
      "item_ids": ["item_456"]
    }
  ],
  "totals": [
    {
      "type": "items_base_amount",
      "display_text": "Item(s) total",
      "amount": 300
    },
    { "type": "subtotal", "display_text": "Subtotal", "amount": 300 },
    { "type": "tax", "display_text": "Tax", "amount": 30 },
    { "type": "fulfillment", "display_text": "Fulfillment", "amount": 100 },
    { "type": "total", "display_text": "Total", "amount": 430 }
  ],
  "fulfillment_options": [
    {
      "type": "shipping",
      "id": "fulfillment_option_123",
      "title": "Standard",
      "description": "Arrives in 4-5 days",
      "carrier": "USPS",
      "earliest_delivery_time": "2025-10-12T07:20:50.52Z",
      "latest_delivery_time": "2025-10-13T07:20:50.52Z",
      "totals": [
        { "type": "total", "display_text": "Shipping", "amount": 100 }
      ]
    },
    {
      "type": "shipping",
      "id": "fulfillment_option_456",
      "title": "Express",
      "description": "Arrives in 1-2 days",
      "carrier": "USPS",
      "earliest_delivery_time": "2025-10-09T07:20:50.52Z",
      "latest_delivery_time": "2025-10-10T07:20:50.52Z",
      "totals": [
        { "type": "total", "display_text": "Express Shipping", "amount": 500 }
      ]
    }
  ],
  "messages": [],
  "links": [
    {
      "type": "terms_of_use",
      "url": "https://www.testshop.com/legal/terms-of-use"
    }
  ]
}
```

### 9.3 Update — Request

```json
{
  "selected_fulfillment_options": [
    {
      "option_id": "fulfillment_option_456",
      "item_ids": ["item_456"]
    }
  ]
}
```

### 9.4 Update — Response (200)

```json
{
  "id": "checkout_session_123",
  "status": "ready_for_payment",
  "currency": "usd",
  "line_items": [
    {
      "id": "line_item_456",
      "item": { "id": "item_456", "quantity": 1 },
      "base_amount": 300,
      "discount": 0,
      "subtotal": 300,
      "tax": 30,
      "total": 330
    }
  ],
  "fulfillment_details": {
    "name": "test",
    "phone_number": "15551234567",
    "email": "test@example.com",
    "address": {
      "name": "test",
      "line_one": "1234 Chat Road",
      "line_two": "",
      "city": "San Francisco",
      "state": "CA",
      "country": "US",
      "postal_code": "94131"
    }
  },
  "selected_fulfillment_options": [
    {
      "option_id": "fulfillment_option_456",
      "item_ids": ["item_456"]
    }
  ],
  "totals": [
    {
      "type": "items_base_amount",
      "display_text": "Item(s) total",
      "amount": 300
    },
    { "type": "subtotal", "display_text": "Subtotal", "amount": 300 },
    { "type": "tax", "display_text": "Tax", "amount": 30 },
    { "type": "fulfillment", "display_text": "Fulfillment", "amount": 500 },
    { "type": "total", "display_text": "Total", "amount": 830 }
  ],
  "fulfillment_options": [
    {
      "type": "shipping",
      "id": "fulfillment_option_123",
      "title": "Standard",
      "description": "Arrives in 4-5 days",
      "carrier": "USPS",
      "earliest_delivery_time": "2025-10-12T07:20:50.52Z",
      "latest_delivery_time": "2025-10-13T07:20:50.52Z",
      "totals": [
        { "type": "total", "display_text": "Shipping", "amount": 100 }
      ]
    },
    {
      "type": "shipping",
      "id": "fulfillment_option_456",
      "title": "Express",
      "description": "Arrives in 1-2 days",
      "carrier": "USPS",
      "earliest_delivery_time": "2025-10-09T07:20:50.52Z",
      "latest_delivery_time": "2025-10-10T07:20:50.52Z",
      "totals": [
        { "type": "total", "display_text": "Express Shipping", "amount": 500 }
      ]
    }
  ],
  "messages": [],
  "links": [
    {
      "type": "terms_of_use",
      "url": "https://www.testshop.com/legal/terms-of-use"
    }
  ]
}
```

### 9.5 Complete — Request

```json
{
  "buyer": {
    "first_name": "John",
    "last_name": "Smith",
    "email": "johnsmith@mail.com",
    "phone_number": "15552003434"
  },
  "payment_data": {
    "handler_id": "card_tokenized",
    "instrument": {
      "type": "card",
      "credential": {
        "type": "spt",
        "token": "spt_123"
      }
    },
    "billing_address": {
      "name": "test",
      "line_one": "1234 Chat Road",
      "line_two": "",
      "city": "San Francisco",
      "state": "CA",
      "country": "US",
      "postal_code": "94131"
    }
  },
  "authentication_result": {
    "outcome": "authenticated",
    "outcome_details": {
      "three_ds_cryptogram": "AbCdEfGhIjKlMnOpQrStUvWxY0=",
      "electronic_commerce_indicator": "05",
      "transaction_id": "dsTransId_abc123",
      "version": "2.2.0"
    }
  }
}
```

If the session is in `authentication_required` state, a client MUST include `authentication_result` appropriate to the session's `authentication_metadata` (see Data Model). If not included, servers MUST respond with a 4XX error as described below.

### 9.6 Complete — Response (200)

```json
{
  "id": "checkout_session_123",
  "buyer": {
    "first_name": "John",
    "last_name": "Smith",
    "email": "johnsmith@mail.com",
    "phone_number": "15552003434"
  },
  "status": "completed",
  "currency": "usd",
  "line_items": [
    {
      "id": "line_item_456",
      "item": { "id": "item_456", "quantity": 1 },
      "base_amount": 300,
      "discount": 0,
      "subtotal": 300,
      "tax": 30,
      "total": 330
    }
  ],
  "fulfillment_details": {
    "name": "test",
    "phone_number": "15551234567",
    "email": "test@example.com",
    "address": {
      "name": "test",
      "line_one": "1234 Chat Road",
      "line_two": "",
      "city": "San Francisco",
      "state": "CA",
      "country": "US",
      "postal_code": "94131"
    }
  },
  "selected_fulfillment_options": [
    {
      "type": "shipping",
      "option_id": "fulfillment_option_456",
      "item_ids": ["item_456"]
    }
  ],
  "totals": [
    {
      "type": "items_base_amount",
      "display_text": "Item(s) total",
      "amount": 300
    },
    { "type": "subtotal", "display_text": "Subtotal", "amount": 300 },
    { "type": "tax", "display_text": "Tax", "amount": 30 },
    { "type": "fulfillment", "display_text": "Fulfillment", "amount": 500 },
    { "type": "total", "display_text": "Total", "amount": 830 }
  ],
  "fulfillment_options": [
    {
      "type": "shipping",
      "id": "fulfillment_option_123",
      "title": "Standard",
      "description": "Arrives in 4-5 days",
      "carrier": "USPS",
      "earliest_delivery_time": "2025-10-12T07:20:50.52Z",
      "latest_delivery_time": "2025-10-13T07:20:50.52Z",
      "totals": [
        { "type": "total", "display_text": "Shipping", "amount": 100 }
      ]
    },
    {
      "type": "shipping",
      "id": "fulfillment_option_456",
      "title": "Express",
      "description": "Arrives in 1-2 days",
      "carrier": "USPS",
      "earliest_delivery_time": "2025-10-09T07:20:50.52Z",
      "latest_delivery_time": "2025-10-10T07:20:50.52Z",
      "totals": [
        { "type": "total", "display_text": "Express Shipping", "amount": 500 }
      ]
    }
  ],
  "messages": [],
  "links": [
    {
      "type": "terms_of_use",
      "url": "https://www.testshop.com/legal/terms-of-use"
    }
  ],
  "order": {
    "id": "ord_abc123",
    "checkout_session_id": "checkout_session_123",
    "permalink_url": "https://example.com/orders/ord_abc123"
  }
}
```

### 9.7 Complete — 400 Example (requires authentication_result)

If a client calls `POST /checkout_sessions/{id}/complete` while `session.status == "authentication_required"` and does not provide `authentication_result`, servers MUST return a 4XX response using the Error schema. Example:

```json
{
  "type": "invalid_request",
  "code": "requires_3ds",
  "message": "This checkout session requires issuer authentication. The request must include 'authentication_result'.",
  "param": "$.authentication_result"
}
```

### 9.8 Cancel — Response (200)

```json
{
  "id": "checkout_session_123",
  "status": "canceled",
  "currency": "usd",
  "line_items": [
    {
      "id": "line_item_456",
      "item": { "id": "item_456", "quantity": 1 },
      "base_amount": 300,
      "discount": 0,
      "subtotal": 300,
      "tax": 30,
      "total": 330
    }
  ],
  "totals": [
    {
      "type": "items_base_amount",
      "display_text": "Item(s) total",
      "amount": 300
    },
    { "type": "subtotal", "display_text": "Subtotal", "amount": 300 },
    { "type": "tax", "display_text": "Tax", "amount": 30 },
    { "type": "fulfillment", "display_text": "Fulfillment", "amount": 500 },
    { "type": "total", "display_text": "Total", "amount": 830 }
  ],
  "messages": [
    {
      "type": "info",
      "content_type": "plain",
      "content": "Checkout session has been canceled."
    }
  ],
  "links": [
    {
      "type": "terms_of_use",
      "url": "https://www.testshop.com/legal/terms-of-use"
    }
  ]
}
```

---

## 10. Conformance Checklist

- [ ] Enforces HTTPS, JSON, and `API-Version: 2026-01-15`
- [ ] Returns **authoritative** cart state on every response
- [ ] Uses **integer** minor units for all monetary amounts
- [ ] Implements create, update (POST), retrieve (GET), complete, cancel
- [ ] Requires `Idempotency-Key` on all POST; returns 400/422/409 per §6
- [ ] Emits flat error objects with `type/code/message/param?`
- [ ] Verifies auth; signs/verifies requests where applicable
- [ ] Emits order webhooks per the Webhooks RFC (separate spec)
- [ ] Uses `fulfillment_details` with nested structure (not flat `fulfillment_address`)
- [ ] Uses `selected_fulfillment_options[]` array (not singular `fulfillment_option_id`)
- [ ] Makes `subtotal` and `tax` optional in `FulfillmentOption` schemas
- [ ] If advertising `session_revision`: returns `revision` on every session, enforces `expected_revision` and `approved_purchase` on complete per §4.4.1 and §6.9

---

## 11. Change Log

- **Unreleased**: Added completion against the approved session (§4.4.1, §6.9): `revision` on sessions, `expected_revision` and `approved_purchase` on complete, `409 session_changed` / `purchase_changed`, the `session_revision` capability, and conformance cases. See SEP #325.
- **Unreleased**: Rewrote §6 (Idempotency, Retries & Concurrency) with full normative rules: mandatory `Idempotency-Key` on all POST requests, request equivalence semantics, replay behavior with `Idempotent-Replayed` header, IETF-aligned error codes (`idempotency_key_required`, `idempotency_conflict`, `idempotency_in_flight`), 5xx caching prohibition, 24-hour key retention, and extension field participation. Removed `request_not_idempotent` from `Error.type` enum. See SEP #120.
- **2026-02-04**: Added optional `resolution` field to Message schemas (info, warning, error) to indicate who resolves the message (`recoverable`, `requires_buyer_input`, `requires_buyer_review`). This enables agents to programmatically determine appropriate error handling strategies.
- **2026-01-12**: Breaking changes for v2:
  - Renamed `fulfillment_address` to `fulfillment_details` with nested structure (`name`, `phone_number`, `email`, `address`)
  - Replaced `fulfillment_option_id` with `selected_fulfillment_options[]` array supporting multiple selections and item mappings
  - Made `subtotal` and `tax` optional in `FulfillmentOption` (both shipping and digital)
  - Added `selected_fulfillment_options` to `UpdateCheckoutRequest`
  - Added `order` details to complete response (already present but now explicitly documented)
- **2025-09-12**: Initial draft; clarified **integer amount** requirement; separated webhooks into dedicated spec.
- **2026-01-16**: Added 3D Secure/authentication flow support 
