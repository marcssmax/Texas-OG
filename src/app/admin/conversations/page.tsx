import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import AgentInbox from "../../agent/AgentInbox";

export const instant = false;

export default async function AdminConversationsPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/customer/login");
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("username, display_name, role, is_main_admin")
    .eq("id", user.id)
    .single();

  if (profileError || !profile) {
    redirect("/customer");
  }

  let canViewConversations = false;
  let canReplyMessages = false;

  if (profile.role === "admin" && profile.is_main_admin === true) {
    canViewConversations = true;
    canReplyMessages = true;
  } else if (profile.role === "agent") {
    const { data: permissions, error: permissionError } = await supabase
      .from("admin_permissions")
      .select("can_view_conversations, can_reply_messages")
      .eq("user_id", user.id)
      .maybeSingle();

    if (!permissionError && permissions) {
      canViewConversations = permissions.can_view_conversations === true;
      canReplyMessages = permissions.can_reply_messages === true;
    }
  }

  if (!canViewConversations || !canReplyMessages) {
    redirect("/customer");
  }

  const displayName =
    profile.display_name || profile.username || "Team member";

  return (
    <AgentInbox
      isAdminView={true}
      agentId={user.id}
      agentName={displayName}
      canReply={canReplyMessages}
      showModerationControls={profile.role === "admin" && profile.is_main_admin === true}
    />
  );
}