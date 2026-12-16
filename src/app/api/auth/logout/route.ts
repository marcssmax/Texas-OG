
import { NextResponse } from "next/server";
import { createClient } from "@/app/lib/supabase/server";

export async function POST(request: Request) {
  const supabase = await createClient();

  // Identify the current user before signing out.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let destination = "/customer/login";

  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role, is_main_admin")
      .eq("id", user.id)
      .maybeSingle();

    if (profile?.role === "admin" && profile.is_main_admin === true) {
      destination = "/admin/login";
    } else if (profile?.role === "agent" || profile?.role === "admin") {
      destination = "/agent/login";
    }
  }

  // End the authenticated session.
  await supabase.auth.signOut();

  return NextResponse.redirect(
    new URL(destination, request.url),
    { status: 303 }
  );
}
