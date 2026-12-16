import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import * as webpush from "web-push";

type Action = "start" | "cancel" | "answered" | "declined";

const ACTIONS: Action[] = ["start", "cancel", "answered", "declined"];

function messagePreview(text: string | null | undefined) {
  const clean = (text || "").replace(/\s+/g, " ").trim();
  if (!clean) return "You have a new message.";
  return clean.length > 100 ? clean.slice(0, 100) + "…" : clean;
}

export async function POST(request: Request) {
  try {
    const authClient = await createClient();

    const {
      data: { user },
      error: authError,
    } = await authClient.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const conversationId = body?.conversationId;
    const messageId = body?.messageId;
    const action = body?.action as Action | undefined;

    // A chat message notification has a messageId and no call action.
    const isMessageRequest =
      typeof messageId === "string" && action === undefined;

    if (typeof conversationId !== "string") {
      return NextResponse.json(
        { error: "Invalid details." },
        { status: 400 }
      );
    }

    if (!isMessageRequest && (!action || !ACTIONS.includes(action))) {
      return NextResponse.json(
        { error: "Invalid call details." },
        { status: 400 }
      );
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    const subject = process.env.VAPID_SUBJECT;

    if (!supabaseUrl || !serviceKey || !publicKey || !privateKey || !subject) {
      console.error("Push notification server configuration is incomplete.");
      return NextResponse.json(
        { error: "Notification service is not configured." },
        { status: 500 }
      );
    }

    const admin = createSupabaseClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("role, username, display_name")
      .eq("id", user.id)
      .single();

    if (profileError || !profile) {
      return NextResponse.json(
        { error: "User profile not found." },
        { status: 403 }
      );
    }

    const { data: conversation, error: conversationError } = await admin
      .from("conversations")
      .select("id, customer_id")
      .eq("id", conversationId)
      .single();

    if (conversationError || !conversation) {
      return NextResponse.json(
        { error: "Conversation not found." },
        { status: 404 }
      );
    }

    const isStaff = profile.role === "agent" || profile.role === "admin";
    const isOwnerCustomer =
      profile.role === "customer" && conversation.customer_id === user.id;

    if (!isStaff && !isOwnerCustomer) {
      return NextResponse.json({ error: "Not allowed." }, { status: 403 });
    }

    const myName =
      profile.display_name?.trim() || profile.username?.trim() || "Customer";

    let recipientIds: string[] = [];
    let payload: Record<string, unknown> | null = null;
    let ttl = 30;

    if (isMessageRequest) {
      // ------------------------------------------------------------------
      // CHAT MESSAGE NOTIFICATION
      // ------------------------------------------------------------------
      const { data: message, error: messageError } = await admin
        .from("messages")
        .select("id, conversation_id, sender_id, body")
        .eq("id", messageId)
        .single();

      if (messageError || !message) {
        return NextResponse.json(
          { error: "Message not found." },
          { status: 404 }
        );
      }

      // The message must belong to this conversation and be sent by this user.
      if (
        message.conversation_id !== conversationId ||
        message.sender_id !== user.id
      ) {
        return NextResponse.json({ error: "Not allowed." }, { status: 403 });
      }

      const tag = `gamebook-message-${conversationId}`;
      const preview = messagePreview(message.body);

      if (isStaff) {
        // An agent replied: notify the customer.
        const { data: settings } = await admin
          .from("portal_settings")
          .select("display_name")
          .eq("id", 1)
          .maybeSingle();

        const supportName = settings?.display_name?.trim() || "Luna Wheel";

        recipientIds = [conversation.customer_id];

        payload = {
          type: "message",
          title: supportName,
          body: preview,
          tag,
          url: `/customer?conversation=${conversationId}`,
        };
      } else {
        // The customer wrote: notify the agents (unless muted or blocked).
        const { data: control } = await admin
          .from("customer_support_controls")
          .select("is_muted, is_blocked")
          .eq("customer_id", user.id)
          .maybeSingle();

        if (control?.is_muted || control?.is_blocked) {
          return NextResponse.json({ success: true, sent: 0 });
        }

        const { data: agents, error: agentsError } = await admin
          .from("profiles")
          .select("id")
          .eq("role", "agent");

        if (agentsError) throw agentsError;

        recipientIds = (agents || [])
          .map((agent) => agent.id)
          .filter((id) => id !== user.id);

        payload = {
          type: "message",
          title: myName,
          body: preview,
          tag,
          url: `/agent?conversation=${conversationId}`,
        };
      }

      ttl = 60 * 60 * 24;
    } else {
      // ------------------------------------------------------------------
      // CALL NOTIFICATIONS (unchanged)
      // ------------------------------------------------------------------
      const tag = `gamebook-call-${conversationId}`;

      if (isStaff) {
        if (action === "answered") {
          // An agent picked up a customer's call: tell the other agents.
          const { data: agents, error: agentsError } = await admin
            .from("profiles")
            .select("id")
            .eq("role", "agent");

          if (agentsError) throw agentsError;

          recipientIds = (agents || [])
            .map((agent) => agent.id)
            .filter((id) => id !== user.id);

          payload = {
            type: "call-answered",
            title: "Call answered",
            body: `${myName} answered the call.`,
            tag,
            url: `/agent?conversation=${conversationId}`,
          };
          ttl = 30;
        } else if (action === "start" || action === "cancel") {
          // An agent is calling the customer (or gave up).
          const { data: settings } = await admin
            .from("portal_settings")
            .select("display_name")
            .eq("id", 1)
            .maybeSingle();

          const supportName = settings?.display_name?.trim() || "Luna Wheel";
          const customerUrl = `/customer?conversation=${conversationId}`;

          recipientIds = [conversation.customer_id];

          payload =
            action === "start"
              ? {
                  type: "call",
                  title: `Incoming call · ${supportName}`,
                  body: "Tap to open and answer.",
                  tag,
                  url: customerUrl,
                }
              : {
                  type: "call-missed",
                  title: "Missed call",
                  body: `${supportName} tried to call you.`,
                  tag,
                  url: customerUrl,
                };

          ttl = action === "start" ? 30 : 60 * 60 * 24;
        }
      } else {
        // The customer is the one calling.
        if (action === "answered") {
          return NextResponse.json({ success: true, sent: 0 });
        }

        // Do not notify agents for muted or blocked customers.
        const { data: control } = await admin
          .from("customer_support_controls")
          .select("is_muted, is_blocked")
          .eq("customer_id", user.id)
          .maybeSingle();

        if (control?.is_muted || control?.is_blocked) {
          return NextResponse.json({ success: true, sent: 0 });
        }

        const { data: agents, error: agentsError } = await admin
          .from("profiles")
          .select("id")
          .eq("role", "agent");

        if (agentsError) throw agentsError;

        recipientIds = (agents || []).map((agent) => agent.id);

        const agentUrl = `/agent?conversation=${conversationId}`;

        if (action === "start") {
          payload = {
            type: "call",
            title: `Incoming call · ${myName}`,
            body: "Tap to open and answer.",
            tag,
            url: agentUrl,
          };
          ttl = 30;
        } else if (action === "declined") {
          payload = {
            type: "call-ended",
            title: "Call ended",
            body: "The call was declined.",
            tag,
            url: agentUrl,
          };
          ttl = 30;
        } else {
          payload = {
            type: "call-missed",
            title: "Missed call",
            body: `${myName} tried to call you.`,
            tag,
            url: agentUrl,
          };
          ttl = 60 * 60 * 24;
        }
      }
    }

    if (!payload || recipientIds.length === 0) {
      return NextResponse.json({ success: true, sent: 0 });
    }

    const { data: subscriptions, error: subscriptionError } = await admin
      .from("push_subscriptions")
      .select("id, user_id, endpoint, p256dh, auth")
      .in("user_id", recipientIds);

    if (subscriptionError) throw subscriptionError;

    if (!subscriptions?.length) {
      return NextResponse.json({ success: true, sent: 0 });
    }

    webpush.setVapidDetails(subject, publicKey, privateKey);

    const message = JSON.stringify(payload);
    let sent = 0;
    const expiredIds: string[] = [];

    await Promise.all(
      subscriptions.map(async (subscription) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: subscription.endpoint,
              keys: {
                p256dh: subscription.p256dh,
                auth: subscription.auth,
              },
            },
            message,
            { TTL: ttl, urgency: "high" }
          );
          sent += 1;
        } catch (error: unknown) {
          const pushError = error as { statusCode?: number; message?: string };

          if (pushError.statusCode === 404 || pushError.statusCode === 410) {
            expiredIds.push(subscription.id);
          }

          console.error("Push delivery failed:", {
            statusCode: pushError.statusCode ?? 0,
            message: pushError.message ?? String(error),
          });
        }
      })
    );

    if (expiredIds.length > 0) {
      await admin.from("push_subscriptions").delete().in("id", expiredIds);
    }

    return NextResponse.json({ success: true, sent });
  } catch (error) {
    console.error("Push notification error:", error);
    return NextResponse.json(
      { error: "Could not send notification." },
      { status: 500 }
    );
  }
}