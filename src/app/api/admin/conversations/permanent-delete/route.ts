
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

export async function POST(request: Request) {
  try {
    // 1. Authenticate the current user.
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    // 2. Verify Main Admin independently on the server.
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role, is_main_admin")
      .eq("id", user.id)
      .single();

    if (
      profileError ||
      !profile ||
      profile.role !== "admin" ||
      profile.is_main_admin !== true
    ) {
      return NextResponse.json(
        { error: "Only the Main Admin can permanently delete conversations." },
        { status: 403 }
      );
    }

    // 3. Validate the conversation ID.
    const body = await request.json();
    const conversationId = body?.conversationId;

    if (
      typeof conversationId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        conversationId
      )
    ) {
      return NextResponse.json(
        { error: "Invalid conversation ID." },
        { status: 400 }
      );
    }

    // 4. Initialize the server-only service-role client.
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceKey) {
      console.error("Permanent deletion service is not configured.");
      return NextResponse.json(
        { error: "Deletion service is not configured." },
        { status: 500 }
      );
    }

    const admin = createSupabaseClient(supabaseUrl, serviceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    // 5. Call the database function through the authenticated client.
    // This preserves auth.uid() for the database authorization check.
    const { data: queuedCount, error: deleteError } = await supabase.rpc(
      "permanently_delete_conversation",
      { p_conversation_id: conversationId }
    );

    if (deleteError) {
      console.error("Permanent conversation deletion failed:", {
        code: deleteError.code,
        message: deleteError.message,
      });

      return NextResponse.json(
        { error: "Could not permanently delete this conversation." },
        { status: 500 }
      );
    }

    // 6. Claim pending Storage cleanup jobs.
    const { data: jobs, error: claimError } = await admin.rpc(
  "claim_gamebook_storage_cleanup_jobs",
  {
    p_limit: 20,
    p_conversation_id: conversationId,
  }
);

    if (claimError) {
      console.error("Storage cleanup job claim failed:", claimError.message);

      // Database deletion succeeded. Jobs remain queued for retry.
      return NextResponse.json({
        success: true,
        deleted: true,
        queued: queuedCount ?? 0,
        cleanupPending: true,
      });
    }

    let cleaned = 0;
    let failed = 0;

    // 7. Remove actual files from private Storage.
    for (const job of jobs ?? []) {
      const { error: storageError } = await admin.storage
        .from(job.bucket_name)
        .remove([job.file_path]);

      if (storageError) {
        failed++;

        await admin
          .from("gamebook_storage_cleanup_jobs")
          .update({
            status: "failed",
            last_error: storageError.message,
            processing_started_at: null,
          })
          .eq("id", job.id);

        continue;
      }

      const { error: updateError } = await admin
        .from("gamebook_storage_cleanup_jobs")
        .update({
          status: "completed",
          processed_at: new Date().toISOString(),
          processing_started_at: null,
          last_error: null,
        })
        .eq("id", job.id);

      if (updateError) {
        failed++;
      } else {
        cleaned++;
      }
    }

    return NextResponse.json({
      success: true,
      deleted: true,
      queued: queuedCount ?? 0,
      cleaned,
      failed,
      cleanupPending: failed > 0 || (jobs ?? []).length < (queuedCount ?? 0),
    });
  } catch (error) {
    console.error("Permanent deletion API error:", error);

    return NextResponse.json(
      { error: "Unexpected permanent deletion error." },
      { status: 500 }
    );
  }
}
