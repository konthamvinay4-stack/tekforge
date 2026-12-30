import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { authenticateAgent } from "@/lib/agent/auth";

export async function POST(request: Request) {
  const agent = await authenticateAgent(request);
  if (!agent) return NextResponse.json({ error: "Invalid, expired or revoked agent credential." }, { status: 401 });
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const { error: insertError } = await agent.admin.from("agent_tokens").insert({ cluster_id: agent.cluster.id, token_hash: tokenHash, expires_at: expiresAt });
  if (insertError) return NextResponse.json({ error: "Unable to rotate agent credential." }, { status: 500 });
  const { error: revokeError } = await agent.admin.from("agent_tokens").update({ revoked_at: new Date().toISOString() }).eq("id", agent.credential.id).is("revoked_at", null);
  if (revokeError) {
    await agent.admin.from("agent_tokens").delete().eq("token_hash", tokenHash);
    return NextResponse.json({ error: "Credential rotation failed; retry with the current token." }, { status: 500 });
  }
  return NextResponse.json({ token, expiresAt }, { headers: { "Cache-Control": "no-store" } });
}
