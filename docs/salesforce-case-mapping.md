# Salesforce Case Mapping

## Goal

Map the normalized n8n request into Salesforce Case creation while staying close to the current Dashboard/Gate support-case shape.

The reference flow is documented in:

- [references/gate-salesforce-case-creation-map.md](./references/gate-salesforce-case-creation-map.md)

## Mapping Rules

| Incoming field | Salesforce target | V1 rule |
| --- | --- | --- |
| `ticket.Issue_Type__c` | `Issue_Type__c` | Pass through |
| `ticket.Issue_Sub_Type__c` | `Issue_Sub_Type__c` | Pass through when present |
| `ticket.Product__c` | `Product__c` | Pass through |
| `ticket.Development_Platform__c` | `Development_Platform__c` | Pass through when present |
| `ticket.SDK_Version__c` | `SDK_Version__c` | Pass through when present |
| `ticket.App_ID__c` | `App_ID__c` | Pass through when present |
| `ticket.Subject` | `Subject` | Pass through |
| `ticket.Description` | `Description` | Base description text |
| `ticket.Steps_to_Reproduce__c` | `Steps_to_Reproduce__c` | Pass through when present |
| `ticket.Priority` | `Priority` | Pass through when present |
| `Gate /dashboard_api/users/me -> email` | `SuppliedEmail` | Primary requester email source |
| `context.user_email` | `SuppliedEmail` | Fallback only when `/dashboard_api/users/me` is unavailable |
| `n8n fixed value` | `Origin` | Default to `Dashboard Webform` for parity with Gate unless the target org has a dedicated AI origin value |
| `Salesforce Contact lookup by email` | `ContactId` | Best effort; omit when no matching contact exists |

## Requester Identity Enrichment

Before creating the case, n8n should:

1. Call Gate `GET /dashboard_api/users/me`
2. Read `email` and map it to `SuppliedEmail`
3. If `/dashboard_api/users/me` is unavailable, use `context.user_email` as the fallback source
4. Fail validation if neither source yields an email
5. Look up Salesforce Contact by email and set `ContactId` if found

The Actionbook does not need to provide `ContactId` directly.

## Description Composition

V1 does not require new Salesforce custom fields for AI context. Instead, n8n appends a structured block to the end of `Description`.

### Format

```text
<original Description>

---
Sendbird AI Context
App ID: <app_id>
AI Agent ID: <ai_agent_id>
Conversation ID: <conversation_id>
Channel URL: <channel_url>
User ID: <user_id>
User Email: <user_email or empty>
User Phone: <user_phone_number or empty>
Transcript Summary: <summary>
```

### Transcript messages

Do not append the full raw transcript to the main description in v1.

Use this rule:

- Always append the transcript summary
- Optionally append a small last-message excerpt if needed during debugging
- Keep the description human-readable for support agents

## Example Final Salesforce Description

```text
Users intermittently see failed_message on reconnect after a brief network drop.

---
Sendbird AI Context
App ID: APP_ID
AI Agent ID: AGENT_ID
Conversation ID: 123456
Channel URL: group_channel_abc
User ID: user-123
User Email: user@example.com
User Phone:
Transcript Summary: Short conversation summary for the case.
```

## V1 Exclusions

- No binary attachments
- No Gate-style org enrichment
- No new Salesforce custom field requirements
- No case comments, updates, or close actions
- No explicit `OwnerId` or assignment-rule override; ownership and routing are left to Salesforce defaults or downstream automation

## Compatibility Notes

- This plan assumes the Salesforce org already supports the near-parity fields used by the current Dashboard/Gate flow.
- If a target Salesforce org is missing one of these custom fields, n8n should strip that field and continue, rather than failing the whole request, unless the field is operationally required.
- Required operational minimum in v1:
  - `Subject`
  - `Description`
  - any required org-specific case defaults configured in Salesforce or n8n

## Known Parity Gaps vs Gate

Compared with Gate `/dashboard_api/sf_cases`, this v1 plan still does not include:

- `Insight_Country_from_Dashboard__c`
- `Insight_Org_Page_Link_from_Dashboard__c`
- `Insight_Org_ID_from_Dashboard__c`
- binary attachment upload

Those fields are added by Gate today in [sf_cases.py](/Users/jason.allshorn/Documents/daily_work_folder/tmp/codebases/repos/sendbird__gate/app/dashboard_api/sf_cases.py#L93), but they remain outside the current n8n packet scope.

## Sales and Billing vs Technical Examples

### Sales and Billing

```json
{
  "Issue_Type__c": "Sales & Billing",
  "Issue_Sub_Type__c": "Plan & Pricing Options",
  "Product__c": "AI Agent",
  "Subject": "Question about plan limits for new rollout",
  "Description": "Need clarification on expected usage thresholds and plan fit for a staged production rollout."
}
```

### Technical Issue

```json
{
  "Issue_Type__c": "Technical Issue",
  "Product__c": "Chat",
  "Development_Platform__c": "JavaScript",
  "SDK_Version__c": "4.12.1",
  "App_ID__c": "sendbird-prod-app",
  "Subject": "Messages fail to send after reconnect",
  "Description": "Users intermittently see failed_message on reconnect after a brief network drop.",
  "Steps_to_Reproduce__c": "1. Join group channel\n2. Disable network\n3. Re-enable network\n4. Send a message",
  "Priority": "P2: Moderate impact in Production with workarounds"
}
```

### Example: final server-side enriched case payload

```json
{
  "Issue_Type__c": "Technical Issue",
  "Product__c": "Chat",
  "Development_Platform__c": "JavaScript",
  "SDK_Version__c": "4.12.1",
  "App_ID__c": "sendbird-prod-app",
  "Subject": "Messages fail to send after reconnect",
  "Description": "Users intermittently see failed_message on reconnect after a brief network drop.\n\n---\nSendbird AI Context\nApp ID: APP_ID\nAI Agent ID: AGENT_ID\nConversation ID: 123456\nChannel URL: group_channel_abc\nUser ID: user-123\nUser Email: user@example.com\nUser Phone:\nTranscript Summary: Short conversation summary for the case.",
  "Steps_to_Reproduce__c": "1. Join group channel\n2. Disable network\n3. Re-enable network\n4. Send a message",
  "Priority": "P2: Moderate impact in Production with workarounds",
  "SuppliedEmail": "user@example.com",
  "Origin": "Dashboard Webform",
  "ContactId": "003XXXXXXXXXXXXXXX"
}
```
