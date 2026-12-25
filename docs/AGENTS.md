# docs/AGENTS.md — Documentation Instructions

## 1. Purpose

This file defines documentation standards for InsightAgent.

The `docs/` directory contains project documentation explaining requirements, architecture, database design, implementation plans, APIs, and technical decisions.

Documentation must accurately reflect the approved design and actual implementation.

Follow the root `AGENTS.md` for project-wide instructions.

## 2. Documentation Principles

- Keep documentation accurate and up to date.
- Prefer clear, direct technical explanations.
- Avoid unnecessary descriptions and repeated information.
- Use consistent terminology across documents.
- Do not document planned functionality as implemented functionality.
- Do not invent requirements, decisions, or implementation details.
- Preserve finalized architectural decisions unless explicitly approved for change.
- Keep documents focused on a single subject where practical.

## 3. Recommended Documentation Structure

Use this structure as a guideline:

```text
docs/
├── requirements/
│   └── project-requirements.md
│
├── architecture/
│   ├── agent-architecture.md
│   └── application-database-design.md
│
├── database/
│   └── ecommerce-database-design.md
│
├── implementation/
│   └── phased-implementation-plan.md
│
├── api/
│
├── technical-decisions/
│
└── README.md
```

This is a suggested organization, not a requirement to move or rename existing documents.

Before creating documentation, inspect the existing repository and reuse existing documents where possible.

Do not create duplicate documents simply because a suggested filename does not exist.

## 4. Requirements Documentation

Requirements documents describe what the application must do.

They should cover:

- Project objectives.
- Functional requirements.
- Non-functional requirements.
- Agent behavior.
- Supported business questions.
- Security requirements.
- Performance and execution constraints.
- MVP scope and exclusions.

Do not mix implementation details into requirements unless necessary to clarify a requirement.

If requirements change, update the relevant document and identify the change.

## 5. Architecture Documentation

Architecture documents explain how the system is designed.

Document:

- Application architecture.
- Agent orchestration and graph flow.
- AgentState and decision contracts.
- Tool architecture.
- SQL generation and execution.
- Investigation and evidence management.
- Conversation persistence and follow-up handling.
- Final answer generation.
- Security and observability.

Use Mermaid diagrams where they make relationships or execution flows easier to understand.

Architecture documentation must reflect approved decisions, not speculative improvements.

When an architectural decision changes:

1. Explain the reason for the change.
2. Obtain project-owner approval.
3. Update the relevant architecture document.
4. Update affected implementation documentation.
5. Identify any implementation work required.

## 6. Database Documentation

Keep application and e-commerce database designs clearly separated.

Application database documentation should describe:

- Tables and columns.
- Primary and foreign keys.
- Relationships.
- Constraints.
- Indexes.
- Data types.
- Persistence decisions.

E-commerce database documentation should describe:

- Business entities.
- Relationships.
- Business data semantics.
- Important constraints.
- Analytical use cases.
- Table and column descriptions.

Business metric definitions belong in the version-controlled YAML metadata files under `database/metadata/`. Documentation may explain these definitions but must not become a conflicting source of truth.

## 7. Implementation Plan Documentation

The phased implementation plan is the source of truth for implementation order.

- Maintain clear phase boundaries.
- Document objectives and deliverables.
- Define acceptance criteria.
- Track completion accurately.
- Distinguish design completion from implementation completion.
- Do not mark a phase complete just because its design has been discussed.

Do not add implementation phases without a concrete project requirement.

## 8. API Documentation

Document APIs when endpoints are introduced.

For each endpoint, include:

- HTTP method and path.
- Purpose.
- Authentication requirements.
- Request parameters and body.
- Response structure.
- Possible error responses.
- Relevant authorization constraints.

Use examples that match actual API schemas and behavior.

Do not document endpoints that have not been implemented as if they were available.

## 9. Technical Decision Records

For significant technical decisions, document:

- Context and problem.
- Decision.
- Reasoning.
- Alternatives considered when relevant.
- Consequences and trade-offs.

Avoid creating a decision record for every minor coding choice.

Do not silently replace an approved decision with a different implementation approach.

## 10. Markdown Standards

- Use Markdown (`.md`) for technical documentation.
- Use descriptive headings.
- Use fenced code blocks with language identifiers.
- Use tables for structured comparisons.
- Use Mermaid for architecture and relationship diagrams where useful.
- Keep paragraphs concise.
- Use consistent terminology and naming.
- Avoid unnecessary decorative formatting.
- Include a last-updated date only when it can be maintained accurately.

## 11. Documentation Accuracy

Clearly distinguish these statuses:

- **Proposed:** Not yet approved.
- **Approved:** Design decision finalized.
- **Planned:** Intended for future implementation.
- **Implemented:** Code exists.
- **Verified:** Relevant behavior has been tested.

Do not claim that something is implemented or verified based only on documentation or generated code.

When implementation differs from documentation, identify the discrepancy and resolve it through the appropriate approval and documentation update process.

## 12. Documentation Maintenance Workflow

Before creating or updating a document:

1. Inspect existing documentation.
2. Identify the authoritative document for the subject.
3. Avoid duplicating existing content.
4. Update the appropriate document.
5. Check references to affected documents.
6. Verify examples, diagrams, and technical details against the implementation or approved design.
7. Report what changed.

Keep documentation changes focused on the task being implemented.

## 13. Scope Control

- Do not create unnecessary documentation.
- Do not duplicate root-level instructions in every document.
- Do not introduce speculative architecture.
- Do not maintain conflicting definitions across Markdown documents and YAML metadata.
- Do not rewrite finalized documents without a concrete reason.
- Do not create documentation for future features unless explicitly requested.