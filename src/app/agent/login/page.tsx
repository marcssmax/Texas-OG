
"use client";

import { useState } from "react";
import Link from "next/link";

export default function AgentLogin() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  async function handleLogin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage("");
    setLoading(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          username,
          password,
          mode: "agent",
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        setMessage(result.error || "Login failed.");
        return;
      }

      window.location.href = result.redirectTo || "/agent";
    } catch {
      setMessage("Unable to connect. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#090D18] px-4 py-10 text-white">

      {/* Black Agent Login Card */}
      <div className="w-full max-w-md rounded-2xl border border-[#687454]/40 bg-black p-8 shadow-2xl">

        {/* Header */}
        <div className="mb-8 text-center">
          <h1 className="text-4xl font-bold tracking-wide text-[#B7E49A]">
            TEXAS-OG
          </h1>

          <p className="mt-2 text-sm font-normal tracking-wide text-[#B7E49A]">
            Stay Connected. Just a Message Away.
          </p>

          <p className="mt-2 text-sm text-[#AAB891]">
            TEXAS-OG SUPPORT TEAM
          </p>

          <h2 className="mt-7 text-2xl font-semibold text-white">
            Agent Login
          </h2>

          <p className="mt-2 text-sm text-[#AAB891]">
            Sign in to access your shared support inbox.
          </p>
        </div>

        {/* Login Form */}
        <form onSubmit={handleLogin} className="space-y-5">

          {/* Agent Email */}
          <div>
            <label className="mb-2 block text-sm font-medium text-[#DCE8D0]">
              Agent Email
            </label>

            <input
              type="email"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter your registered email"
              autoComplete="username"
              required
              className="w-full rounded-lg border border-[#687454] bg-[#090D08] px-4 py-3 text-white outline-none placeholder:text-gray-400 focus:border-[#B7E49A] focus:ring-1 focus:ring-[#B7E49A]"
            />
          </div>

          {/* Password */}
          <div>
            <label className="mb-2 block text-sm font-medium text-[#DCE8D0]">
              Password
            </label>

            <input
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              autoComplete="current-password"
              required
              className="w-full rounded-lg border border-[#687454] bg-[#090D08] px-4 py-3 text-white outline-none placeholder:text-gray-400 focus:border-[#B7E49A] focus:ring-1 focus:ring-[#B7E49A]"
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

          {/* Login Button */}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-[#B7E49A] py-3 font-semibold text-black transition hover:bg-[#C9EBAF] disabled:opacity-50"
          >
            {loading ? "Logging in..." : "Access Agent Dashboard"}
          </button>
        </form>

        {/* Error Message */}
        {message && (
          <p className="mt-5 text-center text-sm text-red-400">
            {message}
          </p>
        )}

        {/* Return Link */}
        <div className="mt-7 border-t border-white/10 pt-5 text-center">
          <Link
            href="/customer/login"
            className="text-sm text-[#AAB891] transition hover:text-[#B7E49A]"
          >
            Return to customer login
          </Link>
        </div>

      </div>
    </main>
  );
}
