import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  if (!auth.user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  try {
    const body = await request.json();
    const clusterId = String(body.clusterId || "");
    const namespace = String(body.namespace || "tekforge");
    const integration = String(body.integration || "");
    const serverUrl = String(body.serverUrl || "");
    const credentialSecret = body.credentialSecret ? String(body.credentialSecret) : null;
    if (!clusterId || !integration) return NextResponse.json({ error: "clusterId and integration are required." }, { status: 400 });
    const { data: cluster, error: clusterError } = await auth.supabase.from("agent_clusters")
      .select("id").eq("id", clusterId).eq("owner_id", auth.user.id).maybeSingle();
    if (clusterError || !cluster) return NextResponse.json({ error: "Cluster not found or access denied." }, { status: 404 });
    if (!/^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/.test(namespace)) return NextResponse.json({ error: "Invalid namespace." }, { status: 400 });
    if (!["sonarqube", "sonarcloud"].includes(integration)) return NextResponse.json({ ok: true, status: "ready", message: "This integration runs locally in the Tekton task; no external connection is required." });
    let parsed: URL;
    try { parsed = new URL(serverUrl); } catch { return NextResponse.json({ error: "A valid server URL is required." }, { status: 400 }); }
    if (parsed.protocol !== "https:" && parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") return NextResponse.json({ error: "Integration URLs must use HTTPS." }, { status: 400 });
    if (credentialSecret && !/^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/.test(credentialSecret)) return NextResponse.json({ error: "Invalid Kubernetes Secret name." }, { status: 400 });
    const admin = createAdminClient();
    const { data, error } = await admin.from("agent_commands").insert({
      cluster_id: clusterId, type: "test-integration",
      payload: { namespace, integration, serverUrl: parsed.toString().replace(/\/$/, ""), credentialSecret },
      status: "queued",
    }).select("id").single();
    if (error || !data) return NextResponse.json({ error: "Unable to queue integration test." }, { status: 500 });
    await admin.from("audit_events").insert({ actor_user_id: auth.user.id, cluster_id: clusterId, action: "integration.test_queued", resource_type: "integration", resource_id: integration });
    return NextResponse.json({ ok: true, commandId: data.id, status: "queued" }, { status: 202 });
  } catch { return NextResponse.json({ error: "Invalid integration test request." }, { status: 400 }); }
}
