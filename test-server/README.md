# Mock Create Ticket Test Server

Small local Express server for exercising the mock ticket workflow at:

- `mock`: `https://workflow.sdix.io/webhook/mock_create_ticket`
- `live`: `https://workflow.sdix.io/webhook/create_ticket`
- `live_test`: `https://n8n.sdix.io/webhook-test/create_ticket`

## What it provides

- Clearly labeled request-body fixtures under `fixtures/request-bodies/`
- Separate JSON Schemas under `schemas/`
- Named targets so you can run against `mock`, `live`, or both
- Endpoints to inspect fixtures and schemas
- Endpoints to run one fixture or all fixtures against the target webhook

## Start

From the workspace root:

```bash
npm run mock-ticket:test-server
```

Or directly:

```bash
node tmp/projects/sbgenai-n8n-salesforce-ticketing/test-server/server.js
```

## Optional env vars

The server auto-loads `.env` files discovered from the current working directory upward. Exported shell vars still take precedence.

- `MOCK_CREATE_TICKET_URL`
- `LIVE_CREATE_TICKET_URL`
- `MOCK_TICKET_DEFAULT_TARGET`
- `MOCK_TICKET_TEST_PORT`
- `MOCK_TICKET_TIMEOUT_MS`
- `MOCK_CREATE_TICKET_SESSION_TOKEN`
- `SENDBIRD_SESSION_TOKEN`
- `X_SENDBIRD_SESSION_TOKEN`
- `x-sendbird-session-token`
- `MOCK_CREATE_TICKET_BEARER_TOKEN`
- `MOCK_CREATE_TICKET_AUTH_HEADER_NAME`
- `MOCK_CREATE_TICKET_AUTH_HEADER_VALUE`
- `MOCK_CREATE_TICKET_HEADERS_JSON`

## Auth examples

Sendbird session token:

```bash
export SENDBIRD_SESSION_TOKEN="your-session-token"
```

The server will send that as:

```text
x-sendbird-session-token: <redacted>
```

If your `.env` already uses the literal header key, that works too:

```text
x-sendbird-session-token=your-session-token
```

Bearer token:

```bash
export MOCK_CREATE_TICKET_BEARER_TOKEN="your-token"
```

Custom header:

```bash
export MOCK_CREATE_TICKET_AUTH_HEADER_NAME="x-api-key"
export MOCK_CREATE_TICKET_AUTH_HEADER_VALUE="your-key"
```

Multiple headers:

```bash
export MOCK_CREATE_TICKET_HEADERS_JSON='{"x-api-key":"your-key","x-env":"staging"}'
```

## Useful routes

- `GET /`
- `GET /health`
- `GET /targets`
- `GET /fixtures`
- `GET /fixtures/V1`
- `GET /fixtures/V1/body`
- `GET /schemas`
- `GET /schemas/salesAndBillingCase`
- `POST /run/V1`
- `POST /run-all`

## Target selection

Run one fixture on `live`:

```bash
curl -X POST 'http://localhost:3077/run/V1?target=live'
```

Run one fixture on `live_test`:

```bash
curl -X POST 'http://localhost:3077/run/V1?target=live_test'
```

Run the full matrix on `live`:

```bash
curl -X POST http://localhost:3077/run-all \
  -H 'content-type: application/json' \
  -d '{"target":"live"}'
```

Run the full matrix on both `mock` and `live`:

```bash
curl -X POST http://localhost:3077/run-all \
  -H 'content-type: application/json' \
  -d '{"targets":["mock","live"]}'
```

## Run only positive fixtures

```bash
curl -X POST http://localhost:3077/run-all \
  -H 'content-type: application/json' \
  -d '{"group":"positive","target":"mock"}'
```

## Run selected fixtures

```bash
curl -X POST http://localhost:3077/run-all \
  -H 'content-type: application/json' \
  -d '{"ids":["V1","N2","N5"],"target":"mock"}'
```
