
import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const username = String(body.username ?? "").trim().toLowerCase();
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");

    if (!/^[a-z0-9]{5,}$/.test(username) ||
        (username.match(/[0-9]/g) ?? []).length < 2) {
      return NextResponse.json(
        { error: "Username must contain at least 5 characters and 2 numbers." },
        { status: 400 }
      );
    }

    if (!EMAIL_REGEX.test(email) || email.length > 254) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    if (password.length < 6 ||
        (password.match(/[0-9]/g) ?? []).length < 2) {
      return NextResponse.json(
        { error: "Password must contain at least 6 characters and 2 numbers." },
        { status: 400 }
      );
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceKey) {
      console.error("SIGNUP: Supabase server configuration is incomplete.");
      return NextResponse.json(
        { error: "Registration is temporarily unavailable." },
        { status: 500 }
      );
    }

    const admin = createAdminClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Check username availability.
    const { data: taken, error: takenError } = await admin.rpc(
      "prepare_signup",
      { p_username: username, p_email: email }
    );

    if (takenError) {
      console.error("SIGNUP prepare_signup failed:", takenError);
      return NextResponse.json(
        { error: "Registration is temporarily unavailable." },
        { status: 500 }
      );
    }

    if (taken === true) {
      return NextResponse.json(
        { error: "That username is already taken. Please choose another." },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    // Pass the chosen username into Supabase Auth metadata.
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          username,
          display_name: username,
        },
      },
    });

    if (error) {
      console.error("SIGNUP ERROR:", {
        message: error.message,
        status: error.status,
        code: (error as { code?: string }).code,
      });

      const msg = error.message.toLowerCase();

      if (msg.includes("rate limit") || msg.includes("too many")) {
        return NextResponse.json(
          { error: "Too many attempts. Please wait and try again." },
          { status: 429 }
        );
      }

      if (msg.includes("already registered") || msg.includes("already exists")) {
        return NextResponse.json(
          { error: "This email is already registered. Please log in instead." },
          { status: 400 }
        );
      }

      return NextResponse.json(
        { error: "Registration failed. Please check your details and try again." },
        { status: 400 }
      );
    }

    if (!data.user) {
      return NextResponse.json(
        { error: "Could not create your account. Please try again." },
        { status: 400 }
      );
    }

    if (
      Array.isArray(data.user.identities) &&
      data.user.identities.length === 0
    ) {
      return NextResponse.json(
        { error: "This email is already registered. Please log in instead." },
        { status: 400 }
      );
    }

    // Explicitly persist the selected username in the profile.
    const { data: existingProfile, error: lookupError } = await admin
      .from("profiles")
      .select("id")
      .eq("id", data.user.id)
      .maybeSingle();

    if (lookupError) {
      console.error("SIGNUP profile lookup failed:", lookupError);
      return NextResponse.json(
        { error: "Account created, but profile setup failed. Please contact support." },
        { status: 500 }
      );
    }

    if (existingProfile) {
      const { error: updateError } = await admin
        .from("profiles")
        .update({
          username,
          display_name: username,
        })
        .eq("id", data.user.id);

      if (updateError) {
        console.error("SIGNUP profile update failed:", updateError);
        return NextResponse.json(
          { error: "Account created, but username setup failed. Please contact support." },
          { status: 500 }
        );
      }
    } else {
      const { error: insertError } = await admin
        .from("profiles")
        .insert({
          id: data.user.id,
          username,
          display_name: username,
          role: "customer",
          is_main_admin: false,
        });

      if (insertError) {
        console.error("SIGNUP profile creation failed:", insertError);
        return NextResponse.json(
          { error: "Account created, but profile setup failed. Please contact support." },
          { status: 500 }
        );
      }
    }

    if (data.session) {
      return NextResponse.json({
        success: true,
        needsVerification: false,
      });
    }

    return NextResponse.json({
      success: true,
      needsVerification: true,
    });
  } catch (err) {
    console.error("SIGNUP UNEXPECTED ERROR:", err);
    return NextResponse.json(
      { error: "Something went wrong. Please try again." },
      { status: 500 }
    );
  }
}
