import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    if (!body.pipelineId || !body.clusterId) return NextResponse.json({ error: "pipelineId and clusterId are required." }, { status: 400 });
    const supabase = await createClient();
    const { data: pipeline, error: pipelineError } = await supabase.from("pipelines")
      .select("id,name,tekton_pipeline_name,spec,applications(project_id,repository_url,default_branch,image_repository)")
      .eq("id", body.pipelineId).single();
    if (pipelineError || !pipeline) return NextResponse.json({ error: "Pipeline not found." }, { status: 404 });
    const { data: cluster } = await supabase.from("agent_clusters").select("id").eq("id", body.clusterId).maybeSingle();
    if (!cluster) return NextResponse.json({ error: "Cluster not found or access denied." }, { status: 404 });
    const namespace = String(body.namespace || "tekforge");
    if (namespace !== "tekforge") return NextResponse.json({ error: "Execution is restricted to the tekforge namespace." }, { status: 400 });
    const application = Array.isArray(pipeline.applications) ? pipeline.applications[0] : pipeline.applications;
    if (!application?.repository_url) return NextResponse.json({ error: "Pipeline application does not have a repository URL." }, { status: 400 });
    if (body.environmentId) {
      const { data: environment } = await supabase.from("environments").select("id,project_id").eq("id", body.environmentId).maybeSingle();
      if (!environment || environment.project_id !== application.project_id) return NextResponse.json({ error: "Environment does not belong to this application project." }, { status: 403 });
    }
    const pipelineName = (pipeline.tekton_pipeline_name || pipeline.name).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "tekforge-pipeline";
    const runName = `tekforge-${Date.now()}`;
    const params = [
      { name: "repository", value: application.repository_url },
      { name: "image", value: application.image_repository || `tekforge/${pipeline.name}` },
    ];
    const admin = createAdminClient();
    const { data: run, error: runError } = await admin.from("pipeline_runs").insert({
      pipeline_id: pipeline.id, environment_id: body.environmentId || null, commit_sha: body.commitSha || null,
      branch: body.branch || application.default_branch || "main", status: "queued", cluster_id: body.clusterId,
      tekton_pipeline_run_name: runName,
    }).select().single();
    if (runError || !run) return NextResponse.json({ error: "Unable to create pipeline run." }, { status: 500 });
    const { data: command, error: commandError } = await admin.from("agent_commands").insert({
      cluster_id: body.clusterId, type: "create-pipelinerun",
      payload: { pipelineRunId: run.id, pipelineName, runName, namespace, params }, status: "queued",
    }).select("id,status").single();
    if (commandError || !command) {
      await admin.from("pipeline_runs").update({ status: "failed", finished_at: new Date().toISOString() }).eq("id", run.id);
      return NextResponse.json({ error: "Unable to queue PipelineRun." }, { status: 500 });
    }
    return NextResponse.json({ run, commandId: command.id, status: "queued", namespace }, { status: 202 });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Failed to start pipeline." }, { status: 500 }); }
}
