import { NextResponse } from "next/server";
import { authenticateAgent } from "@/lib/agent/auth";

export async function POST(request: Request) {
  const agent = await authenticateAgent(request);
  if (!agent) return NextResponse.json({ error: "Invalid, expired or revoked agent credential." }, { status: 401 });
  try {
    const body = await request.json();
    const cluster = body.cluster || {};
    const numeric = (value: unknown) => Number.isSafeInteger(Number(value)) && Number(value) >= 0 ? Number(value) : 0;
    const { error } = await agent.admin.from("agent_clusters").update({
      status: "connected", kubernetes_version: String(cluster.kubernetesVersion || "").slice(0, 80) || null,
      nodes: numeric(cluster.nodes), pods: numeric(cluster.pods), namespaces: numeric(cluster.namespaces), tekton: Boolean(cluster.tekton),
      last_heartbeat: new Date().toISOString(),
      metadata: { services: numeric(cluster.services), deployments: numeric(cluster.deployments), healthyDeployments: numeric(cluster.healthyDeployments), pipelineCount: numeric(cluster.pipelineCount), pipelineRunCount: numeric(cluster.pipelineRunCount), taskRunCount: numeric(cluster.taskRunCount) },
      updated_at: new Date().toISOString(),
    }).eq("id", agent.cluster.id);
    if (error) return NextResponse.json({ error: "Heartbeat update failed." }, { status: 500 });
    return NextResponse.json({ ok: true, clusterId: agent.cluster.id });
  } catch { return NextResponse.json({ error: "Invalid heartbeat payload." }, { status: 400 }); }
}
