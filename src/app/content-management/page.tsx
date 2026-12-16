
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import ContentManager from "./ContentManager";

export const instant = false;

export default function ContentManagementPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-slate-950 p-6 text-white">
          Loading content management...
        </main>
      }
    >
      <ContentManagementContent />
    </Suspense>
  );
}

async function ContentManagementContent() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/agent/login");

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("username, display_name, role, is_main_admin")
    .eq("id", user.id)
    .single();

  if (error || !profile) redirect("/customer");

  const isMainAdmin =
    profile.role === "admin" && profile.is_main_admin === true;

  let canManageNotes = isMainAdmin;
  let canManageAnnouncements = isMainAdmin;
  let canManageSupportInfo = isMainAdmin;

  if (profile.role === "agent") {
    const { data: permissions } = await supabase
      .from("admin_permissions")
      .select(
        "can_manage_notes, can_manage_announcements, can_manage_support_info"
      )
      .eq("user_id", user.id)
      .maybeSingle();

    canManageNotes = permissions?.can_manage_notes === true;
    canManageAnnouncements =
      permissions?.can_manage_announcements === true;
    canManageSupportInfo =
      permissions?.can_manage_support_info === true;
  }

  if (
    !canManageNotes &&
    !canManageAnnouncements &&
    !canManageSupportInfo
  ) {
    redirect("/customer");
  }

  return (
    <ContentManager
      username={profile.display_name || profile.username || "Team member"}
      isMainAdmin={isMainAdmin}
      canManageNotes={canManageNotes}
      canManageAnnouncements={canManageAnnouncements}
      canManageSupportInfo={canManageSupportInfo}
    />
  );
}
