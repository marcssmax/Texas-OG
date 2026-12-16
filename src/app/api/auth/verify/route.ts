import { createClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const email = String(body.email ?? "").trim().toLowerCase();
    const token = String(body.token ?? "").trim();

    if (!EMAIL_REGEX.test(email) || !/^\d{6,10}$/.test(token)) {
      return NextResponse.json(
        { error: "Please enter the verification code from your email." },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    // Checking the code confirms the email and logs the new customer in.
    const { data, error } = await supabase.auth.verifyOtp({
      email,
      token,
      type: "signup",
    });

    if (error || !data.session) {
      if (error) {
        console.error("VERIFY ERROR:", {
          message: error.message,
          status: error.status,
        });
      }

      return NextResponse.json(
        { error: "That code is incorrect or has expired. Please try again." },
        { status: 400 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("VERIFY UNEXPECTED ERROR:", err);
    return NextResponse.json(
      { error: "Something went wrong. Please try again." },
      { status: 500 }
    );
  }
}