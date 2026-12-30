import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  if (!auth.user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const { id } = await context.params;
  const { data: cluster, error: clusterError } = await auth.supabase.from("agent_clusters")
    .select("id").eq("id", id).eq("owner_id", auth.user.id).maybeSingle();
  if (clusterError || !cluster) return NextResponse.json({ error: "Cluster not found." }, { status: 404 });
  const admin = createAdminClient();
  const { error } = await admin.from("agent_tokens").update({ revoked_at: new Date().toISOString() })
    .eq("cluster_id", id).is("revoked_at", null);
  if (error) return NextResponse.json({ error: "Unable to revoke agent credentials." }, { status: 500 });
  await admin.from("agent_clusters").update({ status: "offline", updated_at: new Date().toISOString() }).eq("id", id);
  await admin.from("audit_events").insert({ actor_user_id: auth.user.id, cluster_id: id, action: "agent.credentials_revoked", resource_type: "agent_cluster", resource_id: id });
  return NextResponse.json({ ok: true });
}
