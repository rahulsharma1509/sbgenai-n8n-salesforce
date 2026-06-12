# Test Plan

## Objective

Validate the docs pack, the tool contract, the n8n workflow behavior, and the end-to-end case creation flow before production use.

## Acceptance Criteria

- The SBGenAI tool can be created with the documented config.
- Tool test mode can reach n8n and receive the normalized response.
- n8n rejects invalid auth.
- n8n can resolve requester email from Gate `/dashboard_api/users/me` when the auth context is present.
- n8n creates Salesforce cases from both technical and sales/billing payloads.
- n8n looks up Salesforce Contact by email and sets `ContactId` when available.
- Duplicate create attempts do not create multiple cases.
- Actionbooks can surface case number and URL after the tool call.

## Test Matrix

| Scenario | Input | Expected result |
| --- | --- | --- |
| Happy path technical issue | Full technical payload | `success: true`, `status: "created"`, case ID/number/url returned |
| Happy path sales and billing | Sales payload | `success: true`, `status: "created"` |
| Gate `/me` success | Authenticated n8n call to Gate | Requester email resolved and mapped to `SuppliedEmail` |
| Gate `/me` failure with fallback email | Gate lookup fails, `context.user_email` present | Case still created with fallback `SuppliedEmail` |
| Gate `/me` failure without fallback | Gate lookup fails, no `context.user_email` | `success: false`, `status: "validation_error"` |
| Missing auth header | No `X-N8N-Webhook-Secret` | `success: false`, `status: "auth_error"` |
| Wrong auth header | Invalid secret | `success: false`, `status: "auth_error"` |
| Missing required field | Missing `ticket.Subject` | `success: false`, `status: "validation_error"` |
| Salesforce contact found | Matching contact for requester email | Case created with `ContactId` |
| Salesforce contact not found | No matching contact for requester email | Case created without `ContactId` |
| Salesforce 4xx | Force invalid Salesforce request | `success: false`, `status: "upstream_error"` |
| Salesforce 5xx | Force server-side Salesforce failure | `success: false`, `status: "upstream_error"` |
| Duplicate retry | Same payload twice within TTL | Second call returns `duplicate_suppressed` |
| Transcript summary mapping | Summary present | Description contains the structured AI context block |
| Actionbook smoke test | Confirmed create flow | User-visible response includes case number or URL |

## Manual Validation Steps

### 1. Tool configuration test

- Create the tool in Dashboard using the documented config
- Set `N8N_WEBHOOK_SECRET`
- Use tool test mode with a mock request body
- Confirm the request arrives at n8n with:
  - JSON body
  - `X-N8N-Webhook-Secret`
  - `x-sendbird-signature`

### 2. n8n auth test

- Call the webhook with a valid secret
- Repeat with an invalid secret
- Confirm auth behavior matches the contract

### 3. Gate requester lookup test

- Trigger the workflow with the auth path n8n uses for `GET /dashboard_api/users/me`
- Confirm the response contains requester `email`
- Repeat with the fallback path using `context.user_email`
- Confirm the request fails only when neither source provides an email

### 4. Salesforce mapping test

- Send a technical issue payload
- Confirm the resulting case fields match the mapping doc
- Confirm `SuppliedEmail` is populated from Gate `/dashboard_api/users/me` or fallback email
- Confirm `ContactId` is present when Salesforce contact lookup succeeds
- Confirm the description contains the structured AI context block

### 5. Idempotency test

- Send the same payload twice within `15 minutes`
- Confirm only one Salesforce case is created
- Confirm the second response is `duplicate_suppressed`

### 6. Actionbook smoke test

- Use an Actionbook that gathers ticket data and calls the tool
- Confirm the final user-facing response includes:
  - success confirmation
  - case number
  - case URL when available

## Suggested Test Fixtures

- One technical issue payload
- One sales and billing payload
- One payload that relies on Gate `/dashboard_api/users/me` for email
- One payload that relies on `context.user_email` fallback
- One invalid payload missing required fields
- One payload that triggers a Salesforce-side validation failure
- One repeated payload for dedupe validation

## Exit Criteria

- All scenarios in the matrix behave as expected
- No duplicate case creation under retry
- The normalized response contract is stable enough for Actionbooks to consume
