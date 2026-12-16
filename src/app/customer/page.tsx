
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import CustomerChat from "./CustomerChat";

export const instant = false;

export default async function CustomerDashboard() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/customer/login");
  }

  console.log("GAMEBOOK CUSTOMER ACCOUNT DIAGNOSTIC: " + JSON.stringify({
    username: user.user_metadata?.username ?? null,
    displayName: user.user_metadata?.display_name ?? null,
  }));

  const username =
    user.user_metadata?.username ||
    user.user_metadata?.display_name ||
    "Customer";

  return <CustomerChat username={username} />;
}
