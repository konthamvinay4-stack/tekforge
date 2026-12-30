import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";

export async function GET() {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const { data, error } = await auth.supabase.from("projects").select("*").order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: "Unable to load projects." }, { status: 500 });
  return NextResponse.json({ projects: data });
}

export async function POST(request: Request) {
  const auth = await requireUser();
  if (auth.response || !auth.user) return auth.response;
  try {
    const body = await request.json();
    const name = String(body.name ?? "").trim();
    if (!name || name.length > 120) return NextResponse.json({ error: "Project name must be 1–120 characters." }, { status: 400 });
    const { data, error } = await auth.supabase.from("projects")
      .insert({ name, description: typeof body.description === "string" ? body.description.slice(0, 2000) : null, owner_id: auth.user.id })
      .select().single();
    if (error) return NextResponse.json({ error: "Unable to create project." }, { status: 500 });
    return NextResponse.json({ project: data }, { status: 201 });
  } catch { return NextResponse.json({ error: "Invalid project request." }, { status: 400 }); }
}
