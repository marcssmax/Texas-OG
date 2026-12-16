
import { createClient } from "../../lib/supabase/server";
import { redirect } from "next/navigation";
import MessageManager from "./MessageManager";

export const instant = false;

export default async function MessageManagementPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/customer/login");
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("role, is_main_admin")
    .eq("id", user.id)
    .single();

  const hasAccess =
    profile?.role === "agent" ||
    (profile?.role === "admin" && profile?.is_main_admin === true);

  if (error || !profile || !hasAccess) {
    redirect("/customer");
  }

  return <MessageManager />;
}
