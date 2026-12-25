-- Migration 001: Create application persistence schema
-- Note: The ecommerce schema is created and seeded by seed-generator/.

CREATE SCHEMA IF NOT EXISTS app;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

COMMENT ON SCHEMA app IS
    'Application persistence schema for InsightAgent (tenants, users, conversations, messages, agent execution history, evidence, and findings).';
