import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { compileToTekton, type PipelineGraph } from "@/lib/pipeline-compiler";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  if (!body.clusterId) return NextResponse.json({ error: "clusterId is required." }, { status: 400 });
  const supabase = await createClient();
  const { data: pipeline, error } = await supabase.from("pipelines").select("id,name,tekton_pipeline_name,spec").eq("id", id).single();
  if (error || !pipeline) return NextResponse.json({ error: "Pipeline not found." }, { status: 404 });
  const { data: cluster } = await supabase.from("agent_clusters").select("id").eq("id", body.clusterId).maybeSingle();
  if (!cluster) return NextResponse.json({ error: "Cluster not found or access denied." }, { status: 404 });
  const namespace = String(body.namespace || "tekforge");
  if (namespace !== "tekforge") return NextResponse.json({ error: "Execution is restricted to the tekforge namespace." }, { status: 400 });
  const graph = (body.graph || pipeline.spec?.graph) as PipelineGraph;
  if (!graph?.nodes || !graph?.edges) return NextResponse.json({ error: "A visual pipeline graph is required." }, { status: 400 });
  try {
    const compiled = compileToTekton(graph, pipeline.tekton_pipeline_name || pipeline.name);
    const resources = compiled.resources.map((resource) => ({ ...resource, metadata: { ...(resource.metadata || {}), namespace } }));
    const admin = createAdminClient();
    const { data: command, error: commandError } = await admin.from("agent_commands").insert({
      cluster_id: body.clusterId, type: "apply-pipeline", payload: { pipelineId: id, namespace, resources }, status: "queued",
    }).select("id,status").single();
    if (commandError || !command) return NextResponse.json({ error: "Unable to queue deployment." }, { status: 500 });
    await admin.from("audit_events").insert({ cluster_id: body.clusterId, action: "pipeline.deploy_queued", resource_type: "pipeline", resource_id: id });
    await supabase.from("pipelines").update({ spec: { ...(pipeline.spec || {}), graph, compiled: compiled.pipelineYaml } }).eq("id", id);
    return NextResponse.json({ status: "queued", commandId: command.id, pipelineId: id, clusterId: body.clusterId, namespace, taskNames: compiled.taskNames, resourceCount: resources.length }, { status: 202 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Pipeline compilation failed." }, { status: 400 });
  }
}
