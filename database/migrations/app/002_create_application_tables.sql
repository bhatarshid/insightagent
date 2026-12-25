-- Migration 002: Create approved application persistence tables
-- Source of truth: docs/database/database-design.md

-- =========================================
-- 1. TENANTS
-- =========================================

CREATE TABLE app.tenants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT tenants_status_check
        CHECK (status IN ('active', 'inactive'))
);

COMMENT ON TABLE app.tenants IS
    'Organizations using InsightAgent.';

-- =========================================
-- 2. USERS
-- =========================================

CREATE TABLE app.users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES app.tenants(id),
    email VARCHAR(255) NOT NULL,
    display_name VARCHAR(255) NOT NULL,
    role VARCHAR(30) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT users_status_check
        CHECK (status IN ('active', 'inactive')),

    CONSTRAINT users_tenant_email_unique
        UNIQUE (tenant_id, email)
);

COMMENT ON TABLE app.users IS
    'Authenticated users. Each user belongs to one tenant in the initial version.';

-- =========================================
-- 3. CONVERSATIONS
-- =========================================

CREATE TABLE app.conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES app.tenants(id),
    user_id UUID NOT NULL REFERENCES app.users(id),
    title VARCHAR(255) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT conversations_status_check
        CHECK (status IN ('active', 'archived'))
);

COMMENT ON TABLE app.conversations IS
    'Conversations owned by a user within a tenant. Deleting a conversation archives it.';

-- =========================================
-- 4. MESSAGES
-- =========================================

CREATE TABLE app.messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES app.conversations(id),
    role VARCHAR(20) NOT NULL,
    content TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT messages_role_check
        CHECK (role IN ('user', 'assistant'))
);

COMMENT ON TABLE app.messages IS
    'User questions and assistant responses stored independently from agent execution records.';

-- =========================================
-- 5. AGENT RUNS
-- =========================================

CREATE TABLE app.agent_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES app.conversations(id),
    user_message_id UUID NOT NULL REFERENCES app.messages(id),
    assistant_message_id UUID REFERENCES app.messages(id),
    status VARCHAR(30) NOT NULL DEFAULT 'running',
    analytical_goal TEXT,
    investigation_summary TEXT NOT NULL DEFAULT '',
    current_step INTEGER NOT NULL DEFAULT 0,
    query_count INTEGER NOT NULL DEFAULT 0,
    stop_reason TEXT,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT agent_runs_status_check
        CHECK (
            status IN (
                'running',
                'completed',
                'needs_clarification',
                'stopped',
                'failed'
            )
        ),

    CONSTRAINT agent_runs_current_step_check
        CHECK (current_step >= 0),

    CONSTRAINT agent_runs_query_count_check
        CHECK (query_count >= 0),

    CONSTRAINT agent_runs_user_message_unique
        UNIQUE (user_message_id)
);

COMMENT ON TABLE app.agent_runs IS
    'Individual agent executions triggered by a user message.';

-- =========================================
-- 6. AGENT DECISIONS
-- =========================================

CREATE TABLE app.agent_decisions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_run_id UUID NOT NULL REFERENCES app.agent_runs(id),
    step_number INTEGER NOT NULL,
    action VARCHAR(30) NOT NULL,
    decision_data JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT agent_decisions_step_number_check
        CHECK (step_number > 0),

    CONSTRAINT agent_decisions_action_check
        CHECK (
            action IN (
                'tool_call',
                'final_answer',
                'clarification',
                'safe_stop'
            )
        ),

    CONSTRAINT agent_decisions_run_step_unique
        UNIQUE (agent_run_id, step_number)
);

COMMENT ON TABLE app.agent_decisions IS
    'Structured decisions returned by the LLM for each step in an agent run.';

-- =========================================
-- 7. TOOL EXECUTIONS
-- =========================================

CREATE TABLE app.tool_executions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_decision_id UUID NOT NULL REFERENCES app.agent_decisions(id),
    tool_name VARCHAR(100) NOT NULL,
    arguments JSONB NOT NULL DEFAULT '{}'::jsonb,
    status VARCHAR(20) NOT NULL,
    result JSONB,
    error_code VARCHAR(100),
    error_message TEXT,
    retryable BOOLEAN NOT NULL DEFAULT FALSE,
    duration_ms INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT tool_executions_status_check
        CHECK (status IN ('success', 'error')),

    CONSTRAINT tool_executions_duration_check
        CHECK (duration_ms >= 0)
);

COMMENT ON TABLE app.tool_executions IS
    'Tool calls actually executed by the application in response to an agent decision.';

-- =========================================
-- 8. EVIDENCE
-- =========================================

CREATE TABLE app.evidence (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_run_id UUID NOT NULL REFERENCES app.agent_runs(id),
    tool_execution_id UUID NOT NULL REFERENCES app.tool_executions(id),
    description TEXT NOT NULL,
    data JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE app.evidence IS
    'Curated structured observations collected from tool executions during an investigation.';

-- =========================================
-- 9. FINDINGS
-- =========================================

CREATE TABLE app.findings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_run_id UUID NOT NULL REFERENCES app.agent_runs(id),
    type VARCHAR(30) NOT NULL,
    statement TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT findings_type_check
        CHECK (
            type IN (
                'fact',
                'interpretation',
                'assumption',
                'limitation'
            )
        )
);

COMMENT ON TABLE app.findings IS
    'Facts, interpretations, assumptions, and limitations produced during an investigation.';

-- =========================================
-- 10. FINDING EVIDENCE (JUNCTION TABLE)
-- =========================================

CREATE TABLE app.finding_evidence (
    finding_id UUID NOT NULL REFERENCES app.findings(id),
    evidence_id UUID NOT NULL REFERENCES app.evidence(id),

    PRIMARY KEY (finding_id, evidence_id)
);

COMMENT ON TABLE app.finding_evidence IS
    'Many-to-many link between findings and the evidence records that support them.';

-- =========================================
-- INDEXES
-- =========================================

CREATE INDEX idx_users_tenant_id_email
    ON app.users(tenant_id, email);

CREATE INDEX idx_conversations_tenant_user_updated
    ON app.conversations(tenant_id, user_id, updated_at DESC);

CREATE INDEX idx_messages_conversation_created
    ON app.messages(conversation_id, created_at);

CREATE INDEX idx_agent_runs_conversation_created
    ON app.agent_runs(conversation_id, created_at);

CREATE INDEX idx_agent_decisions_run_step
    ON app.agent_decisions(agent_run_id, step_number);

CREATE INDEX idx_tool_executions_decision_created
    ON app.tool_executions(agent_decision_id, created_at);

CREATE INDEX idx_evidence_agent_run_id
    ON app.evidence(agent_run_id);

CREATE INDEX idx_findings_agent_run_id
    ON app.findings(agent_run_id);

CREATE INDEX idx_finding_evidence_evidence_id
    ON app.finding_evidence(evidence_id);
