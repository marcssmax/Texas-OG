
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import AgentInbox from "./AgentInbox";

export const instant = false;

export default async function AgentDashboard() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/agent/login");
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("username, display_name, role")
    .eq("id", user.id)
    .single();

  if (
    error ||
    !profile ||
    profile.role !== "agent"
  ) {
    redirect("/customer");
  }
    const { data: permissions } = await supabase
    .from("admin_permissions")
    .select(
      "can_manage_notes, can_manage_announcements, can_manage_support_info, can_block_customers, can_mute_customers"
    )
    .eq("user_id", user.id)
    .maybeSingle();

  const canManageNotes = permissions?.can_manage_notes === true;
  const canManageAnnouncements =
    permissions?.can_manage_announcements === true;
  const canManageSupportInfo =
    permissions?.can_manage_support_info === true;

    return (
    <AgentInbox
      agentId={user.id}
      agentName={profile.display_name || profile.username || "Agent"}
      canManageNotes={canManageNotes}
      canManageAnnouncements={canManageAnnouncements}
      canManageSupportInfo={canManageSupportInfo}
      canBlockCustomers={permissions?.can_block_customers === true}
      canMuteCustomers={permissions?.can_mute_customers === true}
    />
  );
}
