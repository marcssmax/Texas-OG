"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";

type Step = "details" | "verify";
type MessageType = "error" | "info" | "success";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESEND_SECONDS = 60;

export default function CustomerSignup() {
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState("");

  const [step, setStep] = useState<Step>("details");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState<MessageType>("error");
  const [cooldown, setCooldown] = useState(0);

  const locked = step === "verify";

  const validUsername =
    /^[a-zA-Z0-9]{5,}$/.test(username) &&
    (username.match(/[0-9]/g) ?? []).length >= 2;

  const validEmail = EMAIL_REGEX.test(email.trim());

  const validPassword =
    password.length >= 6 && (password.match(/[0-9]/g) ?? []).length >= 2;

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((current) => current - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  function showMessage(text: string, type: MessageType) {
    setMessage(text);
    setMessageType(type);
  }

  async function handleSendCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;

    setMessage("");

    if (!validUsername) {
      showMessage("Username needs at least 5 characters and 2 numbers.", "error");
      return;
    }

    if (!validEmail) {
      showMessage("Please enter a valid email address.", "error");
      return;
    }

    if (!validPassword) {
      showMessage("Password needs at least 6 characters and 2 numbers.", "error");
      return;
    }

    if (password !== confirmPassword) {
      showMessage("Passwords do not match.", "error");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: username.trim(),
          email: email.trim(),
          password,
        }),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        showMessage(result.error || "Registration failed.", "error");
        return;
      }

      if (result.needsVerification === false) {
        window.location.href = "/customer";
        return;
      }

      setStep("verify");
      setCode("");
      setCooldown(RESEND_SECONDS);
      showMessage(
        `We sent a verification code to ${email.trim()}. Enter it below.`,
        "info"
      );
    } catch {
      showMessage("Unable to connect. Please try again.", "error");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;

    setMessage("");

    if (!/^\d{6,10}$/.test(code)) {
      showMessage("Please enter the verification code from your email.", "error");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), token: code }),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        showMessage(result.error || "Verification failed.", "error");
        setLoading(false);
        return;
      }

      showMessage("Email verified! Taking you to your account...", "success");
      window.location.href = "/customer";
    } catch {
      showMessage("Unable to connect. Please try again.", "error");
      setLoading(false);
    }
  }

  async function handleResend() {
    if (loading || cooldown > 0) return;

    setMessage("");
    setLoading(true);

    try {
      const response = await fetch("/api/auth/resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        showMessage(result.error || "Could not send a new code.", "error");
        return;
      }

      setCooldown(RESEND_SECONDS);
      showMessage("A new code has been sent to your email.", "info");
    } catch {
      showMessage("Unable to connect. Please try again.", "error");
    } finally {
      setLoading(false);
    }
  }

  function handleChangeDetails() {
    setStep("details");
    setCode("");
    setMessage("");
  }

  const inputClass =
    "w-full rounded-lg border border-[#687454] bg-[#090D08] px-4 py-3 text-white outline-none placeholder:text-gray-400 focus:border-[#B7E49A] focus:ring-1 focus:ring-[#B7E49A] read-only:opacity-60";

  const messageClass =
    messageType === "error"
      ? "text-red-400"
      : messageType === "success"
        ? "text-[#B7E49A]"
        : "text-[#C4D5A8]";

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#090D18] px-4 py-10 text-white">

      {/* Black Signup Card */}
      <div className="w-full max-w-md rounded-2xl border border-[#687454]/40 bg-black p-8 shadow-2xl">

        {/* Header */}
        <div className="mb-8 text-center">
          <h1 className="text-4xl font-bold tracking-wide text-[#B7E49A]">
            TEXAS-OG
          </h1>

          <p className="mt-2 text-[#C4D5A8]">
            Create your customer account
          </p>
        </div>

        <form
          onSubmit={step === "details" ? handleSendCode : handleVerify}
          className="space-y-5"
          noValidate
        >

          {/* Username */}
          <div>
            <label
              htmlFor="username"
              className="mb-2 block text-sm font-medium text-[#DCE8D0]"
            >
              Username
            </label>

            <input
              id="username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Example: game42"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              readOnly={locked}
              required
              className={inputClass}
            />

            <p className="mt-2 text-xs text-[#AAB891]">
              Minimum 5 characters, including at least 2 numbers. Letters and
              numbers only.
            </p>
          </div>

          {/* Email */}
          <div>
            <label
              htmlFor="email"
              className="mb-2 block text-sm font-medium text-[#DCE8D0]"
            >
              Email
            </label>

            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              readOnly={locked}
              required
              className={inputClass}
            />

            <p className="mt-2 text-xs text-[#AAB891]">
              We will send a verification code to this email.
            </p>
          </div>

          {/* Password */}
          <div>
            <label
              htmlFor="password"
              className="mb-2 block text-sm font-medium text-[#DCE8D0]"
            >
              Password
            </label>

            <input
              id="password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Create a password"
              autoComplete="new-password"
              readOnly={locked}
              required
              className={inputClass}
            />

            <p className="mt-2 text-xs text-[#AAB891]">
              Minimum 6 characters, including at least 2 numbers.
            </p>
          </div>

          {/* Confirm Password */}
          <div>
            <label
              htmlFor="confirmPassword"
              className="mb-2 block text-sm font-medium text-[#DCE8D0]"
            >
              Confirm password
            </label>

            <input
              id="confirmPassword"
              type={showPassword ? "text" : "password"}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Enter password again"
              autoComplete="new-password"
              readOnly={locked}
              required
              className={inputClass}
            />
          </div>

          {/* Show Password */}
          <label className="flex items-center gap-2 text-sm text-[#DCE8D0]">
            <input
              type="checkbox"
              checked={showPassword}
              onChange={(e) => setShowPassword(e.target.checked)}
              className="accent-[#B7E49A]"
            />
            Show password
          </label>

          {/* Verification Code */}
          {step === "verify" && (
            <div className="rounded-xl border border-[#687454]/60 bg-[#10150D] p-4">

              <label
                htmlFor="code"
                className="mb-2 block text-sm font-medium text-[#DCE8D0]"
              >
                Verification code
              </label>

              <input
                id="code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) =>
                  setCode(e.target.value.replace(/\D/g, "").slice(0, 10))
                }
                placeholder="Enter the code from your email"
                autoFocus
                required
                className="w-full rounded-lg border border-[#687454] bg-[#090D08] px-4 py-3 text-center text-lg tracking-[0.3em] text-white outline-none focus:border-[#B7E49A] focus:ring-1 focus:ring-[#B7E49A]"
              />

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">

                <button
                  type="button"
                  onClick={handleResend}
                  disabled={loading || cooldown > 0}
                  className="text-[#B7E49A] hover:underline disabled:cursor-not-allowed disabled:text-[#687454] disabled:no-underline"
                >
                  {cooldown > 0
                    ? `Resend code in ${cooldown}s`
                    : "Resend code"}
                </button>

                <button
                  type="button"
                  onClick={handleChangeDetails}
                  disabled={loading}
                  className="text-[#AAB891] hover:text-[#B7E49A] hover:underline"
                >
                  Change email or details
                </button>

              </div>
            </div>
          )}

          {/* Submit Button */}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-[#B7E49A] py-3 font-semibold text-black transition hover:bg-[#C9EBAF] disabled:opacity-50"
          >
            {loading
              ? step === "details"
                ? "Sending code..."
                : "Verifying..."
              : step === "details"
                ? "Send Verification Code"
                : "Verify & Create Account"}
          </button>

        </form>

        {/* Status Message */}
        {message && (
          <p
            role={messageType === "error" ? "alert" : "status"}
            className={`mt-5 text-center text-sm ${messageClass}`}
          >
            {message}
          </p>
        )}

        {/* Spam folder reminder, shown after the code is sent */}
        {step === "verify" && (
          <p className="mt-2 text-center text-sm font-medium text-amber-300">
            Check your spam folder if you don&apos;t see the code.
          </p>
        )}

        {/* Login Link */}
        <p className="mt-6 text-center text-sm text-[#AAB891]">
          Already have an account?{" "}
          <Link
            href="/customer/login"
            className="font-medium text-[#B7E49A] hover:underline"
          >
            Log in
          </Link>
        </p>

      </div>
    </main>
  );
}