# n8n Webhook Contract

## Endpoint

- Method: `POST`
- Path: `/webhook/sendbird/salesforce-case`
- Content type: `application/json`

## Authentication

### Required

- Header: `X-N8N-Webhook-Secret`
- Validation: exact match against the secret configured in n8n

### Optional

- Header: `x-sendbird-signature`
- Validation: verify against the request payload using the Sendbird webhook secret if the customer wants a second layer of trust checking

## Dependent Integrations

### Gate requester lookup

- Endpoint: `GET /dashboard_api/users/me`
- Purpose: resolve the authenticated requester's email address
- Assumption: n8n is already configured to call this endpoint with the required dashboard auth context

### Salesforce contact lookup

- Purpose: resolve `ContactId` by requester email before creating the case
- Behavior: best effort; continue without `ContactId` when no matching contact exists

## Request Contract

### Required top-level fields

- `ticket`
- `context`
- `transcript`

### Required ticket fields

- `Issue_Type__c`
- `Product__c`
- `Subject`
- `Description`

### Required context fields

- `app_id`
- `ai_agent_id`
- `conversation_id`
- `channel_url`
- `user_id`

### Required transcript fields

- `summary`
- `messages`

## Request Example

```json
{
  "ticket": {
    "Issue_Type__c": "Technical Issue",
    "Issue_Sub_Type__c": null,
    "Product__c": "Chat",
    "Development_Platform__c": "JavaScript",
    "SDK_Version__c": "4.12.1",
    "App_ID__c": "sendbird-prod-app",
    "Subject": "Messages fail to send after reconnect",
    "Description": "Users intermittently see failed_message on reconnect after a brief network drop.",
    "Steps_to_Reproduce__c": "1. Join group channel\n2. Disable network\n3. Re-enable network\n4. Send a message",
    "Priority": "P2: Moderate impact in Production with workarounds"
  },
  "context": {
    "app_id": "APP_ID",
    "ai_agent_id": "AGENT_ID",
    "conversation_id": 123456,
    "channel_url": "group_channel_abc",
    "user_id": "user-123",
    "user_email": "user@example.com",
    "user_phone_number": null
  },
  "transcript": {
    "summary": "Short conversation summary for the case.",
    "messages": [
      {
        "role": "user",
        "text": "I cannot send messages after reconnect.",
        "created_at": 1710000000000
      },
      {
        "role": "assistant",
        "text": "I can open a Salesforce ticket for this issue.",
        "created_at": 1710000005000
      }
    ]
  }
}
```

## Requester Email Resolution

Use this order:

1. Call Gate `GET /dashboard_api/users/me`
2. If the response contains `email`, use it as the requester email
3. Else, if `context.user_email` is present, use it as a fallback
4. Else, fail the request with `status: "validation_error"`

`context.user_email` remains optional in the webhook payload because `/dashboard_api/users/me` is the primary source.

## Recommended Validation Rules

- Reject requests without a valid `X-N8N-Webhook-Secret`.
- Reject requests that do not parse as JSON.
- Reject requests missing any required top-level object.
- Reject requests missing required `ticket` or `context` fields.
- Reject requests when requester email cannot be resolved from Gate `/dashboard_api/users/me` or `context.user_email`.
- Accept `null` for optional near-parity fields.
- Cap `transcript.messages` to the last `20` messages or `8 KB` of message text, whichever is smaller.

## Contact Resolution

- After resolving requester email, n8n should look up Salesforce Contact by email
- If a matching contact is found, set `ContactId`
- If no matching contact is found, continue case creation without `ContactId`
- Contact lookup failure should not block case creation unless the Salesforce org explicitly requires `ContactId`

## Idempotency

Because SBGenAI retries transient tool failures, n8n must dedupe repeated create attempts.

### Default algorithm

- Input: `conversation_id + channel_url + Subject + Description`
- Hash: `SHA-256`
- TTL: `15 minutes`

### Duplicate behavior

- If the fingerprint already exists and has a created Salesforce case ID, return success and the prior case details.
- Status value: `duplicate_suppressed`

Example:

```json
{
  "success": true,
  "status": "duplicate_suppressed",
  "case_id": "500XXXXXXXXXXXX",
  "case_number": "00012345",
  "case_url": "https://example.my.salesforce.com/500XXXXXXXXXXXX",
  "message": "Duplicate create request suppressed; existing Salesforce case returned"
}
```

## Success Response

```json
{
  "success": true,
  "status": "created",
  "case_id": "500XXXXXXXXXXXX",
  "case_number": "00012345",
  "case_url": "https://example.my.salesforce.com/500XXXXXXXXXXXX",
  "message": "Salesforce case created successfully"
}
```

## Error Response

```json
{
  "success": false,
  "status": "validation_error",
  "case_id": null,
  "case_number": null,
  "case_url": null,
  "message": "Missing required field: ticket.Subject"
}
```

Allowed non-success `status` values:

- `validation_error`
- `auth_error`
- `upstream_error`

## n8n Workflow Outline

```mermaid
flowchart TD
    A[Webhook Trigger] --> B[Validate X-N8N-Webhook-Secret]
    B --> C[Validate request shape]
    C --> D[Resolve requester email via Gate /users/me or context fallback]
    D --> E[Compute dedupe fingerprint]
    E --> F{Fingerprint exists?}
    F -->|Yes| G[Return duplicate_suppressed]
    F -->|No| H[Lookup Salesforce Contact by email]
    H --> I[Build Salesforce Case payload]
    I --> J[Append transcript/context block to Description]
    J --> K[Create Salesforce Case]
    K --> L[Persist dedupe record]
    L --> M[Return normalized case result]
```

## Salesforce Failure Handling

- `4xx` from Salesforce -> `success: false`, `status: "upstream_error"`
- `5xx` from Salesforce -> `success: false`, `status: "upstream_error"`
- Include the safest useful message in `message`
- Do not leak secrets, raw auth material, or internal stack traces
