-- TekForge production security baseline.
-- Existing records without an owner are intentionally inaccessible to browser users
-- until an administrator explicitly assigns ownership. No unsafe auto-claim is performed.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

alter table public.projects add column if not exists owner_id uuid references auth.users(id) on delete restrict;
alter table public.agent_clusters add column if not exists owner_id uuid references auth.users(id) on delete restrict;

create index if not exists projects_owner_id_idx on public.projects(owner_id);
create index if not exists agent_clusters_owner_id_idx on public.agent_clusters(owner_id);

create table if not exists public.agent_tokens (
  id uuid primary key default gen_random_uuid(),
  cluster_id uuid not null references public.agent_clusters(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists agent_tokens_cluster_idx on public.agent_tokens(cluster_id);
alter table public.agent_tokens enable row level security;
revoke all on public.agent_tokens from anon, authenticated;

alter table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  organization_id uuid,
  cluster_id uuid references public.agent_clusters(id) on delete set null,
  action text not null,
  resource_type text not null,
  resource_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
