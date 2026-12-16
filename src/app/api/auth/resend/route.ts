import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const email = String(body.email ?? "").trim().toLowerCase();

    if (!EMAIL_REGEX.test(email)) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
    });

    if (error) {
      console.error("RESEND ERROR:", {
        message: error.message,
        status: error.status,
      });

      const msg = error.message.toLowerCase();

      if (msg.includes("rate limit") || msg.includes("seconds") || msg.includes("too many")) {
        return NextResponse.json(
          { error: "Please wait a minute before requesting another code." },
          { status: 429 }
        );
      }

      return NextResponse.json(
        { error: "Could not send a new code. Please try again." },
        { status: 400 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("RESEND UNEXPECTED ERROR:", err);
    return NextResponse.json(
      { error: "Something went wrong. Please try again." },
      { status: 500 }
    );
  }
}