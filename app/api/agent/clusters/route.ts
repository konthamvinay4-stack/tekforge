import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";

export async function GET() {
  const auth = await requireUser();
  if (auth.response || !auth.user) return auth.response;
  const { data, error } = await auth.supabase.from("agent_clusters")
    .select("id,name,provider,status,kubernetes_version,nodes,pods,namespaces,tekton,last_heartbeat,metadata,created_at,updated_at")
    .eq("owner_id", auth.user.id).order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: "Unable to load agents." }, { status: 500 });
  const clusters = (data || []).map((cluster) => ({
    ...cluster, status: !cluster.last_heartbeat || Date.now() - new Date(cluster.last_heartbeat).getTime() > 45000 ? "offline" : cluster.status,
  }));
  return NextResponse.json({ clusters }, { headers: { "Cache-Control": "no-store" } });
}
