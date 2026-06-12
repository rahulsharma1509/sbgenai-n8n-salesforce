# SBGenAI Tool Spec

## Tool Identity

- Key: `create_salesforce_case`
- Name: `Create Salesforce Case`
- Scope: app-level reusable tool
- Intended caller: Actionbooks
- Runtime: existing SBGenAI HTTP tool system

## Transport

- Method: `POST`
- URL: `https://<n8n-host>/webhook/sendbird/salesforce-case`
- Required headers:
  - `Content-Type: application/json`
  - `X-N8N-Webhook-Secret: {{env.N8N_WEBHOOK_SECRET}}`
- Automatically added by SBGenAI:
  - `x-sendbird-signature`

## Required Environment Variables

| Key | Purpose | Example |
| --- | --- | --- |
| `N8N_WEBHOOK_SECRET` | Shared secret header sent to n8n | `super-secret-value` |

## Important Runtime Detail

When `body_json_schema` is used, the LLM-facing function arguments are wrapped under `sb_tool_body`.

That means:

- the tool call arguments presented to the model are shaped like:

```json
{
  "sb_tool_body": {
    "...": "..."
  }
}
```

- the actual HTTP request body sent to n8n is only the value of `sb_tool_body`

This is important when testing tool calls or wiring Actionbooks.

## Recommended Tool Behavior

- Thinking message: `Creating your Salesforce ticket now.`
- Fallback message: `I couldn't create the Salesforce case automatically. Please try again or contact support.`
- `jq_transform_filter`: `null`
- `customer_provided_auth_key`: `null`
- `mock.enabled`: `false`

## Human-Readable Body Schema

Use this object as the source content for `body_json_schema`:

```json
{
  "type": "object",
  "properties": {
    "ticket": {
      "type": "object",
      "properties": {
        "Issue_Type__c": { "type": "string" },
        "Issue_Sub_Type__c": { "type": ["string", "null"] },
        "Product__c": { "type": "string" },
        "Development_Platform__c": { "type": ["string", "null"] },
        "SDK_Version__c": { "type": ["string", "null"] },
        "App_ID__c": { "type": ["string", "null"] },
        "Subject": { "type": "string" },
        "Description": { "type": "string" },
        "Steps_to_Reproduce__c": { "type": ["string", "null"] },
        "Priority": { "type": ["string", "null"] }
      },
      "required": [
        "Issue_Type__c",
        "Product__c",
        "Subject",
        "Description"
      ],
      "additionalProperties": false
    },
    "context": {
      "type": "object",
      "properties": {
        "app_id": { "type": "string" },
        "ai_agent_id": { "type": "string" },
        "conversation_id": { "type": "integer" },
        "channel_url": { "type": "string" },
        "user_id": { "type": "string" },
        "user_email": { "type": ["string", "null"] },
        "user_phone_number": { "type": ["string", "null"] }
      },
      "required": [
        "app_id",
        "ai_agent_id",
        "conversation_id",
        "channel_url",
        "user_id"
      ],
      "additionalProperties": false
    },
    "transcript": {
      "type": "object",
      "properties": {
        "summary": { "type": "string" },
        "messages": {
          "type": "array",
          "items": {
            "type": "object",
            "properties": {
              "role": { "type": "string" },
              "text": { "type": "string" },
              "created_at": { "type": "integer" }
            },
            "required": ["role", "text", "created_at"],
            "additionalProperties": false
          }
        }
      },
      "required": ["summary", "messages"],
      "additionalProperties": false
    }
  },
  "required": ["ticket", "context", "transcript"],
  "additionalProperties": false
}
```

## Suggested Dashboard/API Payload

Use this as the baseline shape for `createTool` or Dashboard tool creation.

```json
{
  "name": "Create Salesforce Case",
  "key": "create_salesforce_case",
  "description": "Create a Salesforce case through n8n after the user has confirmed the ticket details.",
  "fallback_message": "I couldn't create the Salesforce case automatically. Please try again or contact support.",
  "multi_language_thinking_message": [],
  "request": {
    "url": "https://<n8n-host>/webhook/sendbird/salesforce-case",
    "method": "POST",
    "headers": {
      "Content-Type": "application/json",
      "X-N8N-Webhook-Secret": "{{env.N8N_WEBHOOK_SECRET}}"
    },
    "params": [],
    "body": [],
    "body_json_schema": "{\"type\":\"object\",\"properties\":{\"ticket\":{\"type\":\"object\"},\"context\":{\"type\":\"object\"},\"transcript\":{\"type\":\"object\"}},\"required\":[\"ticket\",\"context\",\"transcript\"],\"additionalProperties\":false}"
  },
  "mock": {
    "enabled": false,
    "response": ""
  },
  "jq_transform_filter": null,
  "customer_provided_auth_key": null
}
```

Replace the simplified `body_json_schema` string above with the full schema from this document.

## Example Tool Call Arguments

This is the shape the model or Actionbook should produce for the tool call:

```json
{
  "sb_tool_body": {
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
}
```

## Operational Notes

- Use Dashboard tool test mode against a staging n8n webhook before wiring Actionbooks.
- Keep the tool app-scoped so multiple Actionbooks can reuse it.
- Do not rely on Gate `/dashboard_api/sf_cases`, Gate-side contact lookup, or Gate org enrichment in this tool.
- n8n should resolve requester email primarily through Gate `GET /dashboard_api/users/me`.
- `context.user_email` is an optional fallback for requester identity, not the primary source.
- `ContactId` is resolved server-side in n8n and is not part of the Actionbook payload.
