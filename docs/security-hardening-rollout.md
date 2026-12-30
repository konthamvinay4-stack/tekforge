# Security hardening rollout

## Before deploying

1. Confirm Supabase Auth email/password sign-in is enabled and configure the production Site URL and allowed redirect URLs.
2. Take a database backup and test the migration on a disposable Supabase branch or staging project.
3. Identify the intended owner for every existing project and connected cluster. Do not automatically assign all legacy data to the first account.
4. Set the public Supabase URL and publishable key in the application runtime. Keep `SUPABASE_SERVICE_ROLE_KEY` server-only.
5. Ensure the deployed application and agent image versions are compatible before enrolling agents.

## Apply the migration

Apply `supabase/migrations/202612300001_security_hardening.sql` once to the intended Supabase project after reviewing it in staging.

The migration deliberately leaves legacy `projects.owner_id` and `agent_clusters.owner_id` as NULL. Those rows are not visible to browser users after the new RLS policies are installed. Assign ownership only after verifying the mapping:

```sql
select id, email from auth.users order by created_at;
select id, name, owner_id from public.projects order by created_at;
select id, name, owner_id from public.agent_clusters order by created_at;
```

Then assign each existing record to its verified owner:

```sql
update public.projects
set owner_id = '<verified-auth-user-uuid>'
where id = '<verified-project-uuid>' and owner_id is null;

update public.agent_clusters
set owner_id = '<verified-auth-user-uuid>'
where id = '<verified-cluster-uuid>' and owner_id is null;
```

Do not run a blanket update unless every legacy record is confirmed to belong to that one user.

## Agent migration

The old signed HMAC agent tokens are not accepted by the new agent API. After the database migration and application deployment:

1. Revoke/delete the old agent deployment and old credentials.
2. Sign in to TekForge and generate a new agent installation.
3. Apply the newly generated manifest to the target cluster.
4. Confirm heartbeat and command polling.
5. Use the cluster credential revocation endpoint if a token is suspected to be compromised.

## Validation

- Verify an unauthenticated page redirects to `/login`.
- Verify unauthenticated API requests return 401.
- Verify one user cannot read another user's projects or clusters.
- Verify revoked and expired agent tokens return 401.
- Verify two simultaneous command polls cannot claim the same command.
- Verify expired leases are reclaimed.
- Verify unsafe graph paths, invalid image references and cyclic graphs are rejected.
- Verify the GitHub Actions typecheck and production build succeed.

## Known rollout constraint

Do not enable the new application against the production database until the migration has been applied and legacy ownership has been assigned. Existing unowned rows are intentionally fail-closed.
