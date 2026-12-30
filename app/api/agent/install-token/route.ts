import { createHash, randomBytes, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  if (!auth.user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  try {
    const body = await request.json();
    const name = String(body.name || "").trim();
    const provider = String(body.provider || "Other").trim();
    if (!name || name.length > 100) return NextResponse.json({ error: "Cluster name must be 1–100 characters." }, { status: 400 });
    if (!["GKE", "EKS", "AKS", "On-prem / Other", "Other"].includes(provider)) return NextResponse.json({ error: "Unsupported cluster provider." }, { status: 400 });
    const admin = createAdminClient();
    const clusterId = randomUUID();
    const { error: clusterError } = await admin.from("agent_clusters").insert({ id: clusterId, owner_id: auth.user.id, name, provider, status: "pending" });
    if (clusterError) return NextResponse.json({ error: "Unable to register cluster." }, { status: 500 });
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const { error: tokenError } = await admin.from("agent_tokens").insert({ cluster_id: clusterId, token_hash: tokenHash, expires_at: expiresAt });
    if (tokenError) {
      await admin.from("agent_clusters").delete().eq("id", clusterId);
      return NextResponse.json({ error: "Unable to create agent credential." }, { status: 500 });
    }
    await admin.from("audit_events").insert({ actor_user_id: auth.user.id, cluster_id: clusterId, action: "agent.enrolled", resource_type: "agent_cluster", resource_id: clusterId });
    return NextResponse.json({ clusterId, token, expiresAt }, { headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ error: "Invalid enrollment request." }, { status: 400 }); }
}
