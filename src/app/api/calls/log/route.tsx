import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

const OUTCOMES = ["missed", "declined", "completed"];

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
    const callId = body?.callId;
    const callerId = body?.callerId;
    const outcome = body?.outcome;
    const seconds = Number(body?.seconds ?? 0);

    if (
      typeof conversationId !== "string" ||
      typeof callId !== "string" ||
      typeof callerId !== "string" ||
      !/^[A-Za-z0-9-]{8,64}$/.test(callId) ||
      !OUTCOMES.includes(outcome)
    ) {
      return NextResponse.json(
        { error: "Invalid call details." },
        { status: 400 }
      );
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceKey) {
      console.error("CALL LOG: Supabase server configuration is incomplete.");
      return NextResponse.json(
        { error: "Call history is not configured." },
        { status: 500 }
      );
    }

    const admin = createSupabaseClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: profile } = await admin
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    const { data: conversation } = await admin
      .from("conversations")
      .select("id, customer_id")
      .eq("id", conversationId)
      .maybeSingle();

    if (!profile || !conversation) {
      return NextResponse.json(
        { error: "Conversation not found." },
        { status: 404 }
      );
    }

    // Only the two sides of the conversation may add a call log.
    const reporterIsStaff = profile.role === "agent" || profile.role === "admin";
    const reporterIsCustomer =
      profile.role === "customer" && conversation.customer_id === user.id;

    if (!reporterIsStaff && !reporterIsCustomer) {
      return NextResponse.json({ error: "Not allowed." }, { status: 403 });
    }

    // The person who started the call must be the customer or a staff member.
    let callerIsValid = callerId === conversation.customer_id;

    if (!callerIsValid) {
      const { data: callerProfile } = await admin
        .from("profiles")
        .select("role")
        .eq("id", callerId)
        .maybeSingle();

      callerIsValid =
        callerProfile?.role === "agent" || callerProfile?.role === "admin";
    }

    if (!callerIsValid) {
      return NextResponse.json({ error: "Invalid caller." }, { status: 400 });
    }

    // Muted or blocked customers stay silent, so no log for them either.
    const { data: control } = await admin
      .from("customer_support_controls")
      .select("is_muted, is_blocked")
      .eq("customer_id", conversation.customer_id)
      .maybeSingle();

    if (control?.is_muted || control?.is_blocked) {
      return NextResponse.json({ success: true, skipped: true });
    }

    const duration =
      outcome === "completed"
        ? Math.min(Math.max(Math.round(seconds) || 0, 0), 86400)
        : 0;

    const { error: insertError } = await admin.from("messages").insert({
      conversation_id: conversationId,
      sender_id: callerId,
      body: `[[call|${outcome}|${duration}]]`,
      call_id: callId,
    });

    if (insertError) {
      // 23505 means this call was already logged by the other side.
      if (insertError.code === "23505") {
        return NextResponse.json({ success: true, duplicate: true });
      }

      console.error("CALL LOG insert failed:", {
        code: insertError.code,
        message: insertError.message,
      });
      return NextResponse.json(
        { error: "Could not save the call log." },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("CALL LOG error:", error);
    return NextResponse.json(
      { error: "Could not save the call log." },
      { status: 500 }
    );
  }
}