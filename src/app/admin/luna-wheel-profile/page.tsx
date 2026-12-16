
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import ProfileEditor from "./ProfileEditor";

export const instant = false;

export default function LunaWheelProfilePage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-slate-950 p-6 text-white">
          Loading Luna Wheel profile...
        </main>
      }
    >
      <LunaWheelProfileContent />
    </Suspense>
  );
}

async function LunaWheelProfileContent() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/agent/login");

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("username, role, is_main_admin")
    .eq("id", user.id)
    .single();

  if (
    error ||
    !profile ||
    profile.role !== "admin" ||
    profile.is_main_admin !== true
  ) {
    redirect("/customer");
  }

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-white">
      <div className="mx-auto max-w-3xl">
        <a href="/admin" className="text-blue-400">
          ← Back to Admin Dashboard
        </a>

        <h1 className="mt-6 text-3xl font-bold">
          Luna Wheel Profile Management
        </h1>

        <p className="mt-2 text-slate-400">
          Main Admin only. Manage the Luna Wheel customer-facing profile.
        </p>

        <ProfileEditor />
      </div>
    </main>
  );
}
