import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function requireUser() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user || user.is_anonymous) {
    return { response: NextResponse.json({ error: "Authentication required." }, { status: 401 }), supabase, user: null };
  }
  return { response: null, supabase, user };
}
