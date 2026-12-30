import { NextResponse } from "next/server";
import { authenticateAgent } from "@/lib/agent/auth";

export async function POST(request: Request) {
  const agent = await authenticateAgent(request);
  if (!agent) return NextResponse.json({ error: "Invalid, expired or revoked agent credential." }, { status: 401 });
  try {
    const body = await request.json();
    if (typeof body.commandId !== "string" || !["completed", "failed"].includes(body.status)) return NextResponse.json({ error: "Invalid command result." }, { status: 400 });
    const result = body.result && typeof body.result === "object" ? body.result as Record<string, any> : null;
    const errorText = typeof body.error === "string" ? body.error.slice(0, 2000) : null;
    const { data: command, error } = await agent.admin.from("agent_commands")
      .update({ status: body.status, result, error: errorText, completed_at: new Date().toISOString() })
      .eq("id", body.commandId).eq("cluster_id", agent.cluster.id).eq("status", "leased")
      .select("id,type,payload").maybeSingle();
    if (error) return NextResponse.json({ error: "Unable to update command result." }, { status: 500 });
    if (!command) return NextResponse.json({ error: "Command not found, not leased, or owned by another cluster." }, { status: 404 });
    const pipelineRunId = command.payload?.pipelineRunId;
    const resourceName = typeof result?.resource?.metadata?.name === "string" ? result.resource.metadata.name : null;
    if (pipelineRunId && command.type === "create-pipelinerun") {
      await agent.admin.from("pipeline_runs").update({
        status: body.status === "completed" && resourceName ? "running" : "failed",
        tekton_pipeline_run_name: resourceName, started_at: body.status === "completed" && resourceName ? new Date().toISOString() : null,
        finished_at: body.status === "failed" || !resourceName ? new Date().toISOString() : null,
      }).eq("id", pipelineRunId);
    }
    return NextResponse.json({ ok: true });
  } catch { return NextResponse.json({ error: "Invalid command result payload." }, { status: 400 }); }
}
