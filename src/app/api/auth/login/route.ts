import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

// Older customer accounts used a made-up email built from the username.
const LEGACY_EMAIL_DOMAINS = ["users.gamebook.invalid", "gamebook-users.com"];

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const login = String(body.username ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    const requestedMode = body.mode;
const mode =
  requestedMode === "agent" || requestedMode === "admin" ? "agent" : "customer";

    if (!login || !password) {
      return NextResponse.json(
        { error: "Please enter your login details." },
        { status: 400 }
      );
    }

    let emailCandidates: string[];

    if (mode === "agent") {
      // Agents use their actual registered email addresses.
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(login)) {
        return NextResponse.json(
          { error: "Please enter your registered agent email address." },
          { status: 400 }
        );
      }

      emailCandidates = [login];
    } else {
      // Customers log in with their username.
      if (!/^[a-z0-9]{5,}$/.test(login)) {
        return NextResponse.json(
          { error: "Please enter a valid username." },
          { status: 400 }
        );
      }

      emailCandidates = [];

      // Find the email that belongs to this username.
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

      if (supabaseUrl && serviceKey) {
        const admin = createAdminClient(supabaseUrl, serviceKey, {
          auth: { autoRefreshToken: false, persistSession: false },
        });

        const { data: foundEmail, error: lookupError } = await admin.rpc(
          "get_login_email",
          { p_username: login }
        );

        if (lookupError) {
          console.error("LOGIN get_login_email failed:", lookupError);
        } else if (typeof foundEmail === "string" && foundEmail) {
          emailCandidates.push(foundEmail);
        }
      }

      // Fallback for old accounts.
      for (const domain of LEGACY_EMAIL_DOMAINS) {
        const legacy = `${login}@${domain}`;
        if (!emailCandidates.includes(legacy)) emailCandidates.push(legacy);
      }
    }

    const supabase = await createClient();

    let userId: string | null = null;
    let emailNotConfirmed = false;

    for (const candidate of emailCandidates) {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: candidate,
        password,
      });

      if (!error && data.user) {
        userId = data.user.id;
        break;
      }

      if (error?.message?.toLowerCase().includes("not confirmed")) {
        emailNotConfirmed = true;
      }
    }

    if (!userId) {
      if (emailNotConfirmed) {
        return NextResponse.json(
          {
            error:
              "Your email is not verified yet. Please go to Create Account and register again with the same details to get a new code.",
          },
          { status: 403 }
        );
      }

      return NextResponse.json(
        { error: "Incorrect email/username or password." },
        { status: 401 }
      );
    }

    let redirectTo = "/customer";

    if (mode === "agent") {
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", userId)
        .single();

      if (profileError) {
        console.error("AGENT LOGIN PROFILE ERROR:", JSON.stringify(profileError));
      }

      if (
        profileError ||
        !profile ||
        !["agent", "admin"].includes(profile.role)
      ) {
        await supabase.auth.signOut();

        return NextResponse.json(
          { error: "This account does not have agent dashboard access." },
          { status: 403 }
        );
      }

      redirectTo = profile.role === "admin" ? "/admin" : "/agent";
    }

    return NextResponse.json({
      success: true,
      message: "Login successful!",
      redirectTo,
    });
  } catch (error) {
    console.error("Login API error:", error);

    return NextResponse.json(
      { error: "Something went wrong. Please try again." },
      { status: 500 }
    );
  }
}