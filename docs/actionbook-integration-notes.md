# Actionbook Integration Notes

## Scope

Actionbooks are not the main subject of this pack. The goal here is only to define how Actionbooks should consume the public app-level tool.

## Expected Pattern

1. Gather the required ticket fields from the conversation.
2. Confirm that the user wants a Salesforce ticket created.
3. Build the `sb_tool_body` payload.
4. Call `create_salesforce_case`.
5. Surface `case_number` and `case_url` back to the user.

## Recommended Conversation Pattern

- Ask for or infer the key case fields:
  - issue type
  - product
  - subject
  - description
  - optional priority and reproduction steps
- Do not ask the user for `ContactId`; n8n resolves it server-side.
- Do not ask for requester email when n8n can resolve it through Gate `/dashboard_api/users/me`.
- Ask for email only if neither Gate `/dashboard_api/users/me` nor `context.user_email` can provide it.
- Generate a short transcript summary before the tool call.
- Call the tool only after explicit confirmation.

## Example Wiring Flow

```mermaid
flowchart TD
    A[Collect case details] --> B[Summarize issue]
    B --> C[Confirm with user]
    C -->|Yes| D[Build sb_tool_body]
    D --> E[Call create_salesforce_case]
    E --> F[Read normalized result]
    F --> G[Reply with case number and case URL]
    C -->|No| H[Do not call tool]
```

## Expected Tool Input Shape

Actionbooks should pass this object to the tool call:

```json
{
  "sb_tool_body": {
    "ticket": {},
    "context": {},
    "transcript": {}
  }
}
```

## Expected Tool Output Handling

### Success

- Read `case_number`
- Read `case_url`
- Tell the user the case was created
- `SuppliedEmail`, `Origin`, and `ContactId` are enrichment concerns handled by n8n, not Actionbook inputs

### Duplicate suppressed

- Read the previously created `case_number`
- Tell the user an existing case already covers the request

### Failure

- Read `message`
- Tell the user the ticket could not be created automatically
- Offer a manual fallback or human handoff path

## Out of Scope

- Full Actionbook authoring
- Prompt or policy design for trigger logic
- Multi-tool orchestration
- Post-create follow-up actions
