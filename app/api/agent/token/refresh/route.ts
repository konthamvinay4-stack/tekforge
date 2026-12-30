import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { authenticateAgent } from "@/lib/agent/auth";

export async function POST(request: Request) {
  const agent = await authenticateAgent(request);
  if (!agent) return NextResponse.json({ error: "Invalid, expired or revoked agent credential." }, { status: 401 });
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const { error } = await agent.admin.rpc("rotate_agent_token", {
    p_old_hash: agent.tokenHash, p_new_hash: tokenHash, p_expires_at: expiresAt,
  });
  if (error) return NextResponse.json({ error: "Unable to rotate agent credential." }, { status: 401 });
  return NextResponse.json({ token, expiresAt }, { headers: { "Cache-Control": "no-store" } });
}
