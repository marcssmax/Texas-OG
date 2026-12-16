"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

type Props = {
  userId: string;
};

export default function PresenceTracker({ userId }: Props) {
  useEffect(() => {
    if (!userId) return;

    const supabase = createClient();
    let active = true;

    async function heartbeat() {
      if (!active) return;
      const { data: { user }, error: authError } = await supabase.auth.getUser();



      const { error } = await supabase
        .from("user_presence")
        .upsert(
          {
            user_id: userId,
            last_seen_at: new Date().toISOString(),
            last_activity_at: new Date().toISOString(),
          },
          { onConflict: "user_id" }
        );

      if (error) {
  console.error("Presence heartbeat failed:", error);
} else {

}
    }

    void heartbeat();

    const interval = window.setInterval(() => {
      void heartbeat();
    }, 30000);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [userId]);

  return null;
}
