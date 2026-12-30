import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";

export async function GET(request: Request) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  if (!auth.user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const clusterId = new URL(request.url).searchParams.get("clusterId");
  if (!clusterId) return NextResponse.json({ error: "clusterId is required." }, { status: 400 });
  const { data, error } = await auth.supabase.from("agent_clusters")
    .select("id,name,provider,status,kubernetes_version,nodes,pods,namespaces,tekton,last_heartbeat")
    .eq("id", clusterId).eq("owner_id", auth.user.id).maybeSingle();
  if (error) return NextResponse.json({ error: "Unable to load cluster status." }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Cluster not found." }, { status: 404 });
  const stale = !data.last_heartbeat || Date.now() - new Date(data.last_heartbeat).getTime() > 45000;
  return NextResponse.json({ cluster: { id: data.id, name: data.name, provider: data.provider, status: stale ? "offline" : data.status, kubernetesVersion: data.kubernetes_version, nodes: data.nodes, pods: data.pods, namespaces: data.namespaces, tekton: data.tekton, lastHeartbeat: data.last_heartbeat } });
}
