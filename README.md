# SBGenAI → n8n → Salesforce Ticketing — Contact Us Health Checker

## Phase 1 Health Checker

Automated fixture-based health checker for the Contact Us AI Agent webhook pipeline.
Runs hourly via GitHub Actions and posts to Slack on any failure.

### What it does

- Fires 10 pre-built payloads at the target webhook (V1–V5 valid cases, N1–N5 invalid cases)
- Asserts each response matches its expected contract (success flag, validation error shape, Salesforce record ID, etc.)
- Reports pass/fail counts in the Actions log and turns the job red on any failure
- Posts a Slack alert showing which fixtures failed, expected vs. actual values, and response time

### Run locally

```bash
# 1. Install dependencies
cd test-server && npm install && cd ..

# 2. Configure credentials
cp .env.example test-server/.env
# Edit test-server/.env — set MOCK_CREATE_TICKET_AUTH_HEADER_VALUE

# 3. Start the test server
node test-server/server.js

# 4. In a second terminal, run all fixtures
curl -s -X POST http://localhost:3077/run-all \
  -H 'content-type: application/json' \
  -d '{"target":"mock"}' | jq '{total,pass_count,fail_count}'

# 5. (Optional) Preview a Slack failure alert locally
SLACK_WEBHOOK_URL=https://hooks.slack.com/... \
  curl -s -X POST http://localhost:3077/run-all \
    -H 'content-type: application/json' \
    -d '{"target":"mock"}' | node scripts/notify-slack.js --mode=failure
```

### GitHub Actions setup

#### Required secrets (Settings → Secrets and variables → Actions → Secrets)

| Secret name | Value |
|---|---|
| `X_N8N_WEBHOOK_SECRET` | `X-N8N-Webhook-Secret` header value |
| `SLACK_WEBHOOK_URL` | Slack incoming webhook URL for alerts |

#### Optional variables (Settings → Secrets and variables → Actions → Variables)

| Variable name | Default | Description |
|---|---|---|
| `MOCK_TICKET_DEFAULT_TARGET` | `mock` | Target to run against: `mock`, `live`, or `live_test` |
| `SLACK_NOTIFY_ON_SUCCESS` | _(unset)_ | Set to `true` to also post on clean runs |

### Switching from mock to live

When the live n8n workflow is ready:

1. Go to **Settings → Secrets and variables → Actions → Variables**
2. Set `MOCK_TICKET_DEFAULT_TARGET` to `live` (or `live_test` for the n8n test listener)
3. No YAML changes needed — the next scheduled run targets the live endpoint

To trigger a one-off run against a specific target without changing the variable:
→ **Actions → Health Check — Contact Us AI Agent → Run workflow → pick target**

---

## Purpose

This folder is an implementation-ready docs pack for a v1 integration that uses Sendbird SBGenAI HTTP tools to call n8n and create Salesforce Cases.

The chosen runtime path is:

`SBGenAI Tool -> n8n webhook -> Gate /dashboard_api/users/me -> Salesforce Contact lookup -> Salesforce Case API`

This project does not use Gate `/dashboard_api/sf_cases` at runtime. The Gate flow is reused as a field-mapping reference, and Gate `/dashboard_api/users/me` is reused as the primary requester-email source.

## V1 Decisions

- Use the existing SBGenAI HTTP tool system. Do not build a new native integration.
- Expose one reusable app-level tool: `create_salesforce_case`.
- Keep the case payload near-parity with the current Dashboard/Gate case fields.
- Add transcript and conversation/agent identifiers to support AI-created cases.
- Use a custom secret header for n8n authentication: `X-N8N-Webhook-Secret`.
- Allow optional verification of `x-sendbird-signature` on the n8n side.
- Resolve requester email via Gate `/dashboard_api/users/me` when n8n has the required auth context.
- Use `context.user_email` only as a fallback when `/dashboard_api/users/me` is unavailable.
- Resolve `ContactId` inside n8n by looking up Salesforce Contact by requester email.
- Exclude binary attachments in v1.
- Exclude case updates, comments, closes, and non-create lifecycle actions in v1.

## Document Index

- [Architecture](./docs/architecture.md)
- [SBGenAI Tool Spec](./docs/sbgenai-tool-spec.md)
- [n8n Webhook Contract](./docs/n8n-webhook-contract.md)
- [Salesforce Case Mapping](./docs/salesforce-case-mapping.md)
- [Actionbook Integration Notes](./docs/actionbook-integration-notes.md)
- [Test Plan](./docs/test-plan.md)
- [Gate Reference Mapping](./docs/references/gate-salesforce-case-creation-map.md)

## Recommended Implementation Order

1. Lock the n8n webhook request and response contract.
2. Confirm the Gate `/dashboard_api/users/me` auth path n8n will use.
3. Configure the SBGenAI tool with the JSON body schema in this pack.
4. Build the n8n workflow and Salesforce mapping.
5. Test the tool in Dashboard tool test mode against n8n.
6. Wire the tool into Actionbooks.
7. Run the end-to-end validation scenarios in the test plan.

## Source of Truth

- Use [SBGenAI Tool Spec](./docs/sbgenai-tool-spec.md) for the tool configuration.
- Use [n8n Webhook Contract](./docs/n8n-webhook-contract.md) for the webhook contract.
- Use [Salesforce Case Mapping](./docs/salesforce-case-mapping.md) for the Salesforce field mapping.
- Use [Gate Reference Mapping](./docs/references/gate-salesforce-case-creation-map.md) only as historical/reference context.
