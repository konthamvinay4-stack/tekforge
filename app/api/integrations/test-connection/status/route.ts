import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";

export async function GET(request: Request) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  if (!auth.user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id is required." }, { status: 400 });
  const { data, error } = await auth.supabase.from("agent_commands")
    .select("id,status,result,error,completed_at").eq("id", id).maybeSingle();
  if (error || !data) return NextResponse.json({ error: "Connection test not found." }, { status: 404 });
  return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
}
