# Gate Salesforce Case Creation Map

## Scope

This document maps the Sendbird Dashboard support form to the Gate API Salesforce Case creation flow.

It covers:
- the frontend form fields and visibility rules
- the Gate endpoint that receives the form
- the Salesforce `Case` payload Gate creates
- the separate attachment upload flow

## Source Files

- Frontend submit API: [support.ts](/Users/jason.allshorn/Documents/daily_work_folder/tmp/codebases/repos/sendbird__sbdashboard/app/common/api/support.ts#L3)
- Frontend form: [SupportForm.tsx](/Users/jason.allshorn/Documents/daily_work_folder/tmp/codebases/repos/sendbird__sbdashboard/app/common/containers/support/SupportForm.tsx#L96)
- Frontend app ID selector: [AppIdSelect.tsx](/Users/jason.allshorn/Documents/daily_work_folder/tmp/codebases/repos/sendbird__sbdashboard/app/common/containers/support/AppIdSelect.tsx#L55)
- Frontend constants: [constants.ts](/Users/jason.allshorn/Documents/daily_work_folder/tmp/codebases/repos/sendbird__sbdashboard/app/common/containers/support/constants.ts#L1)
- Gate route registration: [urls.py](/Users/jason.allshorn/Documents/daily_work_folder/tmp/codebases/repos/sendbird__gate/app/urls.py#L235)
- Gate Salesforce case handler: [sf_cases.py](/Users/jason.allshorn/Documents/daily_work_folder/tmp/codebases/repos/sendbird__gate/app/dashboard_api/sf_cases.py#L33)
- Gate tests: [test_api_sf_cases.py](/Users/jason.allshorn/Documents/daily_work_folder/tmp/codebases/repos/sendbird__gate/tests/dashboard_api/sf_cases/test_api_sf_cases.py#L90)

## High-Level Summary

- Dashboard submits to `POST /dashboard_api/sf_cases/`.
- The payload is sent as `multipart/form-data`, not raw JSON.
- Gate validates the user and permissions, builds a Salesforce `Case` payload, and calls `sf.Case.create(data)`.
- If files are attached, Gate uploads them afterward as Salesforce `Attachment` records tied to the created case.

## End-to-End Flow

```mermaid
sequenceDiagram
    participant U as Dashboard User
    participant F as SupportForm.tsx
    participant G as Gate /dashboard_api/sf_cases
    participant SF as Salesforce Service Cloud

    U->>F: Fill support form
    F->>F: Apply visibility and required-field rules
    F->>G: POST multipart/form-data
    G->>G: Validate org membership
    G->>G: Validate SUPPORT_TECHNICAL permission
    G->>G: Enforce rate limit and attachment limits
    G->>SF: Lookup Contact by email (best effort)
    G->>SF: Create Case via sf.Case.create(data)
    alt Attachments present
        G->>SF: POST Attachment records
    end
    G-->>F: 200 OK
    F-->>U: Show success toast
```

## Form Branching Logic

```mermaid
flowchart TD
    A[Issue_Type__c selected] --> B{Issue type}
    B -->|Sales & Billing| C[Show Issue_Sub_Type__c]
    B -->|Sales & Billing| D[Show Product__c]
    B -->|Best Practices & Strategy Questions| E[Show technical field set]
    B -->|Technical Issue| E
    B -->|Feedback & Feature Request| E
    B -->|Other issues| F[Show common fields only]

    E --> G[Product__c]
    G --> H{Product has platform list?}
    H -->|Yes| I[Show Development_Platform__c]
    H -->|Yes| J[Show SDK_Version__c]
    H -->|No| K[Hide platform and SDK fields]
    E --> L[Show App_ID__c]
    E --> M[Show Steps_to_Reproduce__c]
    E --> N[Show Attachments]

    C --> O[Common fields]
    D --> O
    F --> O
    E --> O

    O --> P[Subject]
    O --> Q[Description]
    O --> R{Issue type is Sales & Billing?}
    R -->|No| S[Show Priority]
    R -->|Yes| T[Hide Priority]
```

## Route and Backend Entry Point

- Route: `POST /dashboard_api/sf_cases/`
- Registered in Gate at [urls.py](/Users/jason.allshorn/Documents/daily_work_folder/tmp/codebases/repos/sendbird__gate/app/urls.py#L235)
- Handler: `SFCasesViewSet.create()` in [sf_cases.py](/Users/jason.allshorn/Documents/daily_work_folder/tmp/codebases/repos/sendbird__gate/app/dashboard_api/sf_cases.py#L58)

## Auth, Permission, and Validation Rules

Gate enforces the following before creating the case:

- Dashboard session authentication is required.
- The user must be an `OrganizationMembers` record.
- The user must have `Permission.SUPPORT_TECHNICAL`.
- Rate limit: `10/hour` per user on create.
- Max attachments: `10`
- Max single attachment size: `25MB`

Relevant lines:
- Authentication and viewset: [sf_cases.py](/Users/jason.allshorn/Documents/daily_work_folder/tmp/codebases/repos/sendbird__gate/app/dashboard_api/sf_cases.py#L33)
- Permission validation: [sf_cases.py](/Users/jason.allshorn/Documents/daily_work_folder/tmp/codebases/repos/sendbird__gate/app/dashboard_api/sf_cases.py#L68)
- Rate limit: [sf_cases.py](/Users/jason.allshorn/Documents/daily_work_folder/tmp/codebases/repos/sendbird__gate/app/dashboard_api/sf_cases.py#L53)
- Attachment limits: [sf_cases.py](/Users/jason.allshorn/Documents/daily_work_folder/tmp/codebases/repos/sendbird__gate/app/dashboard_api/sf_cases.py#L74)

## Frontend Field Map

These are the fields defined in the dashboard support form.

| UI label | Field key | Shown when | Required | Notes |
| --- | --- | --- | --- | --- |
| Issue type | `Issue_Type__c` | Always | Yes | Main branching field |
| Issue sub-type | `Issue_Sub_Type__c` | Only when `Issue_Type__c = Sales & Billing` | Yes | Sales and billing only |
| Product | `Product__c` | Sales and billing, plus technical issue types | Yes | Drives platform visibility for technical issues |
| Development platform | `Development_Platform__c` | Technical issue types, only when product supports it | Yes when visible | Hidden for products without platform options |
| SDK version | `SDK_Version__c` | Same as platform field | No | Plain text |
| App ID | `App_ID__c` | Technical issue types | Yes | Selected app ID string |
| Subject | `Subject` | Normal submit path | Yes | Plain text |
| Description | `Description` | Normal submit path | Yes | Plain text |
| Steps to reproduce | `Steps_to_Reproduce__c` | Technical issue types | No | Plain text |
| Attachments | `Attachments` | Technical issue types | No | Multipart file array; not included in `Case.create` |
| Priority | `Priority` | All issue types except `Sales & Billing` | Yes when visible | Hidden for sales and billing |

## Allowed Values

### `Issue_Type__c`

- `Sales & Billing`
- `Best Practices & Strategy Questions`
- `Technical Issue`
- `Feedback & Feature Request`
- `Other issues`

### `Issue_Sub_Type__c`

Shown only for `Sales & Billing`.

- `Billing & Payment Related`
- `Cancel Subscription`
- `Demo Request`
- `Enable Premium Feature(s)`
- `Free Trial-Related Inquiries`
- `Plan & Pricing Options`
- `Renewals`
- `Upgrade or Modify Plan`
- `Usage or Overage-Related Inquiries`

### `Product__c`

- `Business Messaging`
- `Advanced Moderation`
- `Salesforce Connector`
- `Chat`
- `Calls`
- `Desk`
- `Live`
- `UIKit`
- `Dashboard`
- `AI Agent`

### `Development_Platform__c`

Available values depend on the selected product.

| Product | Platform values |
| --- | --- |
| `Chat` | `Platform API`, `JavaScript`, `Android`, `iOS`, `.Net`, `Unity`, `Flutter`, `Unreal`, `Others` |
| `Calls` | `Platform API`, `JavaScript`, `Android`, `iOS`, `React Native`, `Unity`, `Others` |
| `Desk` | `Platform API`, `JavaScript`, `Android`, `iOS`, `Others` |
| `Live` | `Platform API`, `JavaScript`, `Android`, `iOS`, `Others` |
| `UIKit` | `Android`, `iOS`, `React`, `React Native`, `Others` |
| Other products | No platform field shown |

### `Priority`

- `P3: General Issue`
- `P2: Moderate impact in Production with workarounds`
- `P1: Key functionality impaired in Production: No workarounds`

## Query Param Prefill Mapping

The dashboard form can prefill some fields from URL query params.

| Query param | Frontend target field | Example |
| --- | --- | --- |
| `category` | `Issue_Type__c` | `technical_issue` -> `Technical Issue` |
| `subcategory` | `Issue_Sub_Type__c` | `demo_request` -> `Demo Request` |
| `product` | `Product__c` | `salesforce_connector` -> `Salesforce Connector` |
| `subject` | `Subject` | Free-form string |

These mappings are applied in [SupportForm.tsx](/Users/jason.allshorn/Documents/daily_work_folder/tmp/codebases/repos/sendbird__sbdashboard/app/common/containers/support/SupportForm.tsx#L249).

## Payload Shape: Frontend to Gate

### Important Note

The actual transport is `multipart/form-data`, because files can be attached.

The JSON examples below are logical payloads for documentation purposes. They represent the fields that are appended to the multipart request.

### Example: technical issue logical payload

```json
{
  "Issue_Type__c": "Technical Issue",
  "Product__c": "Chat",
  "Development_Platform__c": "JavaScript",
  "SDK_Version__c": "4.12.1",
  "App_ID__c": "sendbird-prod-app",
  "Subject": "Messages fail to send after reconnect",
  "Description": "Users intermittently see failed_message on reconnect after a brief network drop.",
  "Steps_to_Reproduce__c": "1. Join group channel\n2. Disable network for 5 seconds\n3. Re-enable network\n4. Send a message",
  "Priority": "P2: Moderate impact in Production with workarounds",
  "Attachments": [
    "network-log.txt",
    "console-screenshot.png"
  ]
}
```

### Example: sales and billing logical payload

```json
{
  "Issue_Type__c": "Sales & Billing",
  "Issue_Sub_Type__c": "Plan & Pricing Options",
  "Product__c": "AI Agent",
  "Subject": "Question about plan limits for new rollout",
  "Description": "Need clarification on expected usage thresholds and plan fit for a staged production rollout."
}
```

## Payload Shape: Gate to Salesforce Case

Gate turns the submitted form data into a Salesforce `Case` payload and adds several server-side fields.

Backend logic:
- Build `data` from request body
- Force `SuppliedEmail = request.user.email`
- Force `Origin = "Dashboard Webform"`
- Optionally add `Insight_Country_from_Dashboard__c`
- Optionally add `ContactId`
- In production only, add `Insight_Org_Page_Link_from_Dashboard__c` and `Insight_Org_ID_from_Dashboard__c`

Relevant lines:
- Data construction: [sf_cases.py](/Users/jason.allshorn/Documents/daily_work_folder/tmp/codebases/repos/sendbird__gate/app/dashboard_api/sf_cases.py#L84)
- Contact lookup: [sf_cases.py](/Users/jason.allshorn/Documents/daily_work_folder/tmp/codebases/repos/sendbird__gate/app/dashboard_api/sf_cases.py#L126)
- Case create: [sf_cases.py](/Users/jason.allshorn/Documents/daily_work_folder/tmp/codebases/repos/sendbird__gate/app/dashboard_api/sf_cases.py#L135)

### Example: production case payload sent to Salesforce

```json
{
  "Issue_Type__c": "Technical Issue",
  "Product__c": "Chat",
  "Development_Platform__c": "JavaScript",
  "SDK_Version__c": "4.12.1",
  "App_ID__c": "sendbird-prod-app",
  "Subject": "Messages fail to send after reconnect",
  "Description": "Users intermittently see failed_message on reconnect after a brief network drop.",
  "Steps_to_Reproduce__c": "1. Join group channel\n2. Disable network for 5 seconds\n3. Re-enable network\n4. Send a message",
  "Priority": "P2: Moderate impact in Production with workarounds",
  "SuppliedEmail": "user@example.com",
  "Origin": "Dashboard Webform",
  "Insight_Country_from_Dashboard__c": "United States",
  "ContactId": "003XXXXXXXXXXXXXXX",
  "Insight_Org_Page_Link_from_Dashboard__c": "https://insight.example.com/crm_organizations/org_uid_123/",
  "Insight_Org_ID_from_Dashboard__c": "org_uid_123"
}
```

### Production vs non-production behavior

| Environment | Salesforce host | Salesforce domain | Extra org fields added |
| --- | --- | --- | --- |
| Production | `https://sendbird.my.salesforce.com` | `None` | Yes |
| Non-production | `https://sendbird--partial.my.salesforce.com` | `"test"` | No |

Source: [sf_cases.py](/Users/jason.allshorn/Documents/daily_work_folder/tmp/codebases/repos/sendbird__gate/app/dashboard_api/sf_cases.py#L93)

## Attachment Flow

Attachments are not included in the `sf.Case.create(data)` call.

Instead, Gate:
1. creates the Salesforce case
2. takes the returned case ID
3. base64-encodes each file
4. posts each file to Salesforce `Attachment`

Source: [sf_cases.py](/Users/jason.allshorn/Documents/daily_work_folder/tmp/codebases/repos/sendbird__gate/app/dashboard_api/sf_cases.py#L137)

### Example attachment payload to Salesforce

```json
{
  "ParentId": "500XXXXXXXXXXXXXXX",
  "Body": "<base64 file bytes>",
  "Name": "console-screenshot.png",
  "ContentType": "image/png"
}
```

Endpoint used by Gate:

```text
POST https://sendbird.my.salesforce.com/services/data/v39.0/sobjects/Attachment
```

Non-production uses:

```text
POST https://sendbird--partial.my.salesforce.com/services/data/v39.0/sobjects/Attachment
```

## Free Trial Missing Mode

There is a special dashboard mode for free-trial activation issues.

When `isFreeTrialMissing` is true, the form pre-populates and effectively locks these values:

```json
{
  "Product__c": "Chat",
  "Development_Platform__c": "Platform API",
  "SDK_Version__c": null,
  "Subject": "Error type: Free trial couldn't be activated.",
  "Issue_Type__c": "Technical Issue",
  "Issue_Sub_Type__c": null,
  "Steps_to_Reproduce__c": null,
  "Priority": "P3: General Issue",
  "Attachments": null
}
```

Source: [SupportForm.tsx](/Users/jason.allshorn/Documents/daily_work_folder/tmp/codebases/repos/sendbird__sbdashboard/app/common/containers/support/SupportForm.tsx#L192)

## Community Gating Behavior

For these issue types:
- `Best Practices & Strategy Questions`
- `Technical Issue`
- `Feedback & Feature Request`
- `Other issues`

the full submit form is only shown when the current account is allowed to submit technical issues.

If not, the user sees a support-plan/community CTA instead of the full ticket submission form.

Source: [SupportForm.tsx](/Users/jason.allshorn/Documents/daily_work_folder/tmp/codebases/repos/sendbird__sbdashboard/app/common/containers/support/SupportForm.tsx#L532)

## Minimal cURL Example

This is closer to the real wire format than the JSON examples above.

```bash
curl -X POST "https://<gate-host>/dashboard_api/sf_cases/" \
  -H "Cookie: <dashboard-session-cookie>" \
  -F "Issue_Type__c=Technical Issue" \
  -F "Product__c=Chat" \
  -F "Development_Platform__c=JavaScript" \
  -F "SDK_Version__c=4.12.1" \
  -F "App_ID__c=sendbird-prod-app" \
  -F "Subject=Messages fail to send after reconnect" \
  -F "Description=Users intermittently see failed_message on reconnect after a brief network drop." \
  -F "Steps_to_Reproduce__c=1. Join group channel 2. Disable network 3. Re-enable network 4. Send a message" \
  -F "Priority=P2: Moderate impact in Production with workarounds" \
  -F "Attachments=@console-screenshot.png"
```

## Practical Notes

- `Attachments` is a frontend concept and multipart field name. Gate removes it from the main `Case` payload before `sf.Case.create`.
- `App_ID__c` is submitted as a plain app ID string.
- `ContactId` is best effort. If contact lookup fails, case creation still continues.
- Country enrichment is best effort. Failure does not block case creation.
- Attachment upload failure raises a validation error even if the case was already created.

## Quick Reference

```mermaid
flowchart LR
    A[Dashboard Support Form] --> B[POST /dashboard_api/sf_cases/]
    B --> C[Gate builds Salesforce Case payload]
    C --> D[sf.Case.create]
    D --> E[Case ID returned]
    E --> F[Upload Attachment records]
```

