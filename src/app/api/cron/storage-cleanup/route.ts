// Place at: src/app/api/cron/storage-cleanup/route.ts
import { NextResponse, connection } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function GET(request: Request) {
  await connection(); // run at request time, never during the build

  try {
    // Verify that this request comes from Vercel Cron.
    const cronSecret = process.env.CRON_SECRET;

    if (!cronSecret) {
      console.error("CRON_SECRET is not configured.");

      return NextResponse.json(
        { error: "Cron service is not configured." },
        { status: 500 }
      );
    }

    const authorization = request.headers.get("authorization");

    if (authorization !== `Bearer ${cronSecret}`) {
      return NextResponse.json(
        { error: "Unauthorized." },
        { status: 401 }
      );
    }

    // Initialize the server-only service-role client.
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceKey) {
      return NextResponse.json(
        { error: "Storage cleanup is not configured." },
        { status: 500 }
      );
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    // Claim up to 20 pending, failed, or recoverable jobs.
    const { data: jobs, error: claimError } = await admin.rpc(
      "claim_gamebook_storage_cleanup_jobs",
      { p_limit: 20 }
    );

    if (claimError) {
      console.error("Could not claim cleanup jobs:", claimError.message);

      return NextResponse.json(
        { error: "Could not claim cleanup jobs." },
        { status: 500 }
      );
    }

    let cleaned = 0;
    let failed = 0;

    for (const job of jobs ?? []) {
      try {
        const { error: storageError } = await admin.storage
          .from(job.bucket_name)
          .remove([job.file_path]);

        if (storageError) {
          throw new Error(storageError.message);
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
          throw new Error(updateError.message);
        }

        cleaned++;
      } catch (error) {
        failed++;

        const message =
          error instanceof Error
            ? error.message
            : "Unknown Storage cleanup error.";

        console.error("Storage cleanup job failed:", job.id, message);

        await admin
          .from("gamebook_storage_cleanup_jobs")
          .update({
            status: "failed",
            last_error: message.slice(0, 1000),
            processing_started_at: null,
          })
          .eq("id", job.id);
      }
    }

    return NextResponse.json({
      success: true,
      claimed: (jobs ?? []).length,
      cleaned,
      failed,
    });
  } catch (error) {
    console.error("Storage cleanup worker error:", error);

    return NextResponse.json(
      { error: "Unexpected cleanup worker error." },
      { status: 500 }
    );
  }
}