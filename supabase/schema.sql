-- API Dependency Visualizer -- Supabase schema
--
-- Run this once in the Supabase SQL editor (or via `supabase db push` /
-- your migration tool of choice). The Go backend also calls
-- EnsureSchema() on boot with the same CREATE TABLE IF NOT EXISTS
-- statements, so this file is the source of truth for anyone managing
-- migrations by hand and a safety net if the app is pointed at a fresh
-- database.
--
-- Security model: the frontend NEVER talks to Supabase directly. Only
-- the Go backend holds the DATABASE_URL / service-role credentials.
-- Row Level Security is enabled with no policies for the anon/authenticated
-- roles, so even if a Supabase anon key ever leaked to the client, it
-- could not read or write these tables -- only the backend's direct
-- Postgres connection (which bypasses RLS as the table owner) can.

create extension if not exists pgcrypto;

-- Current, "live" version of each YAML document.
create table if not exists yaml_documents (
    id          uuid primary key default gen_random_uuid(),
    filename    text not null unique,
    content     text not null,
    version     integer not null default 1,
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now()
);

comment on table yaml_documents is
    'One row per YAML dependency file. GET /api/graph reads every row here and rebuilds the dependency graph on demand.';

-- Append-only history: one row per create/update/delete, so the full
-- edit history of every document is recoverable even after a delete.
create table if not exists yaml_document_versions (
    id           uuid primary key default gen_random_uuid(),
    document_id  uuid not null,
    filename     text not null,
    version      integer not null,
    content      text not null,
    change_type  text not null check (change_type in ('created', 'updated', 'deleted')),
    created_at   timestamptz not null default now()
);

comment on table yaml_document_versions is
    'Immutable version history for yaml_documents. Rows are never updated or deleted, only inserted.';

create index if not exists idx_yaml_document_versions_document_id
    on yaml_document_versions (document_id, version desc);

create index if not exists idx_yaml_documents_filename
    on yaml_documents (filename);

-- Row Level Security: lock the tables down entirely from Supabase's
-- PostgREST/anon and authenticated roles. No policies are defined, so
-- both roles get zero access by default. The Go backend connects with
-- its own Postgres role (via DATABASE_URL) and is unaffected by RLS
-- unless that role is also granted to `authenticated`/`anon` -- it isn't.
alter table yaml_documents enable row level security;
alter table yaml_document_versions enable row level security;

-- (Intentionally no CREATE POLICY statements: default-deny for anon/authenticated.)
