import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

export async function authenticateAgent(request: Request) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token || token.length < 32 || token.length > 512) return null;
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const admin = createAdminClient();
  const { data: credential, error } = await admin.from("agent_tokens")
    .select("id,cluster_id,expires_at,revoked_at").eq("token_hash", tokenHash).maybeSingle();
  if (error || !credential || credential.revoked_at || Date.parse(credential.expires_at) <= Date.now()) return null;
  const { data: cluster, error: clusterError } = await admin.from("agent_clusters")
    .select("id,name,provider,owner_id").eq("id", credential.cluster_id).maybeSingle();
  if (clusterError || !cluster) return null;
  await admin.from("agent_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", credential.id);
  return { admin, credential, cluster, tokenHash };
}
