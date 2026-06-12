# Architecture

## System Overview

The integration uses the existing SBGenAI HTTP tool framework. The tool does not talk to Salesforce directly. It sends a normalized JSON payload to n8n, and n8n is responsible for authentication, requester identity enrichment, idempotency, mapping, and Salesforce Case creation.

```mermaid
sequenceDiagram
    participant U as End User
    participant A as Actionbook / Agent
    participant T as SBGenAI HTTP Tool
    participant N as n8n Webhook
    participant G as Gate
    participant SF as Salesforce

    U->>A: Reports issue and requests help
    A->>A: Gather required case fields
    A->>T: Call create_salesforce_case
    T->>N: POST JSON + secret header + x-sendbird-signature
    N->>N: Validate auth and dedupe
    N->>G: GET /dashboard_api/users/me
    G-->>N: requester email
    N->>SF: Lookup Contact by email
    SF-->>N: ContactId or not found
    N->>SF: Create Case
    SF-->>N: case_id / case_number / case_url
    N-->>T: Normalized result JSON
    T-->>A: Tool result
    A-->>U: Confirm case creation and share case number/url
```

## Trust Boundaries

```mermaid
flowchart LR
    subgraph Sendbird
        SB[SBGenAI Tool Runtime]
        AB[Actionbook]
        GATE[Gate /dashboard_api/users/me]
    end

    subgraph Customer
        N8N[n8n Workflow]
    end

    subgraph CRM
        SF[Salesforce]
    end

    AB --> SB
    SB -->|X-N8N-Webhook-Secret + x-sendbird-signature| N8N
    N8N -->|Dashboard auth context| GATE
    N8N -->|Salesforce API auth| SF
```

- Sendbird owns tool execution and signing.
- Gate owns the authenticated dashboard user context used by `/dashboard_api/users/me`.
- n8n owns webhook authentication, requester identity enrichment, dedupe, normalization, and Salesforce API behavior.
- Salesforce owns final case persistence and IDs.

## Why n8n Owns Creation

- It keeps Salesforce credentials and business logic outside SBGenAI.
- It gives one place to handle Gate lookup, Salesforce contact lookup, auth, retries, dedupe, response shaping, and future branching.
- It avoids coupling v1 to Gate's existing support form flow.

## Requester Identity Source

- Primary source: Gate `GET /dashboard_api/users/me`
- Fallback source: `context.user_email` from the tool payload
- If neither source yields an email, n8n should fail the request as a validation error
- After resolving the requester email, n8n should perform a best-effort Salesforce Contact lookup and set `ContactId` when found

## Retry and Idempotency

SBGenAI's HTTP tool runtime already retries transient failures. Because of that, n8n must be idempotent.

V1 default:

- Fingerprint key: `conversation_id + channel_url + Subject + Description`
- Hash algorithm: SHA-256
- Dedupe TTL: `15 minutes`
- Duplicate behavior: return success with status `duplicate_suppressed` and include the already-created case info when available

## Data Ownership

- Actionbooks provide the orchestration and decide when to call the tool.
- The tool sends the payload in one normalized structure.
- n8n resolves the requester email, optionally looks up Salesforce Contact, and converts the normalized payload into a Salesforce Case request.
- Transcript and identifiers are appended to the Salesforce case description in a structured block.

## V1 Non-Goals

- No binary file attachments
- No case comments or follow-up updates
- No case close or solve automation
- No dependence on Gate `/dashboard_api/sf_cases`
- No requirement to expose a new Gate endpoint for `ContactId`
- No requirement for new Salesforce custom fields
