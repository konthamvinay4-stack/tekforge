import { NextResponse } from "next/server";
import { authenticateAgent } from "@/lib/agent/auth";

export async function GET(request: Request) {
  const agent = await authenticateAgent(request);
  if (!agent) return NextResponse.json({ error: "Invalid, expired or revoked agent credential." }, { status: 401 });
  const rawLimit = Number(new URL(request.url).searchParams.get("limit") || 5);
  const limit = Number.isFinite(rawLimit) ? Math.min(20, Math.max(1, Math.trunc(rawLimit))) : 5;
  const { data, error } = await agent.admin.rpc("claim_agent_commands", { p_cluster_id: agent.cluster.id, p_limit: limit });
  if (error) return NextResponse.json({ error: "Unable to claim agent commands." }, { status: 500 });
  return NextResponse.json({ commands: data || [] }, { headers: { "Cache-Control": "no-store" } });
}
