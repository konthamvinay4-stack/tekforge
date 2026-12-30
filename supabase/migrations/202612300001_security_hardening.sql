-- TekForge security hardening baseline.
-- Legacy rows remain ownerless and therefore inaccessible to browser roles until explicitly assigned.
create extension if not exists pgcrypto;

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

create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  cluster_id uuid references public.agent_clusters(id) on delete set null,
  action text not null,
  resource_type text not null,
  resource_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_events_created_idx on public.audit_events(created_at desc);
create index if not exists audit_events_cluster_idx on public.audit_events(cluster_id, created_at desc);
alter table public.audit_events enable row level security;
revoke all on public.audit_events from anon, authenticated;

alter table public.agent_commands add column if not exists attempt_count integer not null default 0;
alter table public.agent_commands add column if not exists lease_expires_at timestamptz;
create index if not exists agent_commands_lease_idx on public.agent_commands(cluster_id, status, lease_expires_at);

-- Remove every existing permissive policy from the protected tables, including MVP policies.
do $$
declare p record;
begin
  for p in select schemaname, tablename, policyname from pg_policies
    where schemaname = 'public'
      and tablename in ('projects','applications','environments','pipelines','pipeline_runs','pipeline_tasks','releases','release_promotions','agent_clusters','agent_commands')
  loop
    execute format('drop policy if exists %I on %I.%I', p.policyname, p.schemaname, p.tablename);
  end loop;
end $$;

create policy projects_select_owner on public.projects for select to authenticated using (owner_id = (select auth.uid()));
create policy projects_insert_owner on public.projects for insert to authenticated with check (owner_id = (select auth.uid()));
create policy projects_update_owner on public.projects for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy projects_delete_owner on public.projects for delete to authenticated using (owner_id = (select auth.uid()));

create policy applications_select_owner on public.applications for select to authenticated using (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));
create policy applications_insert_owner on public.applications for insert to authenticated with check (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));
create policy applications_update_owner on public.applications for update to authenticated using (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid()))) with check (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));
create policy applications_delete_owner on public.applications for delete to authenticated using (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));

create policy environments_select_owner on public.environments for select to authenticated using (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));
create policy environments_insert_owner on public.environments for insert to authenticated with check (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));
create policy environments_update_owner on public.environments for update to authenticated using (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid()))) with check (exists (select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())));

create policy pipelines_select_owner on public.pipelines for select to authenticated using (exists (select 1 from public.applications a join public.projects p on p.id = a.project_id where a.id = application_id and p.owner_id = (select auth.uid())));
create policy pipelines_insert_owner on public.pipelines for insert to authenticated with check (exists (select 1 from public.applications a join public.projects p on p.id = a.project_id where a.id = application_id and p.owner_id = (select auth.uid())));
create policy pipelines_update_owner on public.pipelines for update to authenticated using (exists (select 1 from public.applications a join public.projects p on p.id = a.project_id where a.id = application_id and p.owner_id = (select auth.uid()))) with check (exists (select 1 from public.applications a join public.projects p on p.id = a.project_id where a.id = application_id and p.owner_id = (select auth.uid())));

create policy pipeline_runs_select_owner on public.pipeline_runs for select to authenticated using (exists (select 1 from public.pipelines pl join public.applications a on a.id = pl.application_id join public.projects p on p.id = a.project_id where pl.id = pipeline_id and p.owner_id = (select auth.uid())) and (cluster_id is null or exists (select 1 from public.agent_clusters c where c.id = cluster_id and c.owner_id = (select auth.uid()))) and (environment_id is null or exists (select 1 from public.environments e join public.projects ep on ep.id = e.project_id where e.id = environment_id and ep.owner_id = (select auth.uid()))));
create policy pipeline_runs_insert_owner on public.pipeline_runs for insert to authenticated with check (exists (select 1 from public.pipelines pl join public.applications a on a.id = pl.application_id join public.projects p on p.id = a.project_id where pl.id = pipeline_id and p.owner_id = (select auth.uid())) and (cluster_id is null or exists (select 1 from public.agent_clusters c where c.id = cluster_id and c.owner_id = (select auth.uid()))) and (environment_id is null or exists (select 1 from public.environments e join public.projects ep on ep.id = e.project_id where e.id = environment_id and ep.owner_id = (select auth.uid()))));
create policy pipeline_runs_update_owner on public.pipeline_runs for update to authenticated using (exists (select 1 from public.pipelines pl join public.applications a on a.id = pl.application_id join public.projects p on p.id = a.project_id where pl.id = pipeline_id and p.owner_id = (select auth.uid())) and (cluster_id is null or exists (select 1 from public.agent_clusters c where c.id = cluster_id and c.owner_id = (select auth.uid()))) and (environment_id is null or exists (select 1 from public.environments e join public.projects ep on ep.id = e.project_id where e.id = environment_id and ep.owner_id = (select auth.uid())))) with check (exists (select 1 from public.pipelines pl join public.applications a on a.id = pl.application_id join public.projects p on p.id = a.project_id where pl.id = pipeline_id and p.owner_id = (select auth.uid())) and (cluster_id is null or exists (select 1 from public.agent_clusters c where c.id = cluster_id and c.owner_id = (select auth.uid()))) and (environment_id is null or exists (select 1 from public.environments e join public.projects ep on ep.id = e.project_id where e.id = environment_id and ep.owner_id = (select auth.uid()))));

create policy pipeline_tasks_select_owner on public.pipeline_tasks for select to authenticated using (exists (select 1 from public.pipeline_runs r join public.pipelines pl on pl.id = r.pipeline_id join public.applications a on a.id = pl.application_id join public.projects p on p.id = a.project_id where r.id = pipeline_run_id and p.owner_id = (select auth.uid())));
create policy pipeline_tasks_insert_owner on public.pipeline_tasks for insert to authenticated with check (exists (select 1 from public.pipeline_runs r join public.pipelines pl on pl.id = r.pipeline_id join public.applications a on a.id = pl.application_id join public.projects p on p.id = a.project_id where r.id = pipeline_run_id and p.owner_id = (select auth.uid())));
create policy pipeline_tasks_update_owner on public.pipeline_tasks for update to authenticated using (exists (select 1 from public.pipeline_runs r join public.pipelines pl on pl.id = r.pipeline_id join public.applications a on a.id = pl.application_id join public.projects p on p.id = a.project_id where r.id = pipeline_run_id and p.owner_id = (select auth.uid()))) with check (exists (select 1 from public.pipeline_runs r join public.pipelines pl on pl.id = r.pipeline_id join public.applications a on a.id = pl.application_id join public.projects p on p.id = a.project_id where r.id = pipeline_run_id and p.owner_id = (select auth.uid())));

create policy agent_clusters_select_owner on public.agent_clusters for select to authenticated using (owner_id = (select auth.uid()));
create policy agent_clusters_insert_owner on public.agent_clusters for insert to authenticated with check (owner_id = (select auth.uid()));
create policy agent_clusters_update_owner on public.agent_clusters for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy agent_commands_select_owner on public.agent_commands for select to authenticated using (exists (select 1 from public.agent_clusters c where c.id = cluster_id and c.owner_id = (select auth.uid())));

create policy releases_select_owner on public.releases for select to authenticated using (exists (select 1 from public.applications a join public.projects p on p.id = a.project_id where a.id = application_id and p.owner_id = (select auth.uid())));
create policy releases_insert_owner on public.releases for insert to authenticated with check (exists (select 1 from public.applications a join public.projects p on p.id = a.project_id where a.id = application_id and p.owner_id = (select auth.uid())));
create policy releases_update_owner on public.releases for update to authenticated using (exists (select 1 from public.applications a join public.projects p on p.id = a.project_id where a.id = application_id and p.owner_id = (select auth.uid()))) with check (exists (select 1 from public.applications a join public.projects p on p.id = a.project_id where a.id = application_id and p.owner_id = (select auth.uid())));
create policy release_promotions_select_owner on public.release_promotions for select to authenticated using (exists (select 1 from public.releases r join public.applications a on a.id = r.application_id join public.projects p on p.id = a.project_id where r.id = release_id and p.owner_id = (select auth.uid())));
create policy release_promotions_insert_owner on public.release_promotions for insert to authenticated with check (exists (select 1 from public.releases r join public.applications a on a.id = r.application_id join public.projects p on p.id = a.project_id where r.id = release_id and p.owner_id = (select auth.uid())));
create policy release_promotions_update_owner on public.release_promotions for update to authenticated using (exists (select 1 from public.releases r join public.applications a on a.id = r.application_id join public.projects p on p.id = a.project_id where r.id = release_id and p.owner_id = (select auth.uid())));

create or replace function public.claim_agent_commands(p_cluster_id uuid, p_limit integer default 5)
returns setof public.agent_commands
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  return query
  with picked as (
    select id from public.agent_commands
    where cluster_id = p_cluster_id and (status = 'queued' or (status = 'leased' and lease_expires_at < now()))
    order by created_at
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 5), 20))
  )
  update public.agent_commands c
  set status = 'leased', leased_at = now(), lease_expires_at = now() + interval '2 minutes',
      attempt_count = c.attempt_count + 1
  from picked where c.id = picked.id
  returning c.*;
end;
$$;
revoke all on function public.claim_agent_commands(uuid, integer) from public, anon, authenticated;
grant execute on function public.claim_agent_commands(uuid, integer) to service_role;

 
create or replace function public.rotate_agent_token(p_old_hash text, p_new_hash text, p_expires_at timestamptz)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare v_cluster_id uuid;
begin
  update public.agent_tokens
  set revoked_at = now()
  where token_hash = p_old_hash and revoked_at is null and expires_at > now()
  returning cluster_id into v_cluster_id;
  if v_cluster_id is null then
    raise exception 'Agent credential is invalid, expired or already rotated';
  end if;
  insert into public.agent_tokens(cluster_id, token_hash, expires_at)
  values (v_cluster_id, p_new_hash, p_expires_at);
  return v_cluster_id;
end;
$$;
revoke all on function public.rotate_agent_token(text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.rotate_agent_token(text, text, timestamptz) to service_role;
