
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
    <main className="flex min-h-screen items-center justify-center bg-[#090b12] px-4 py-10 text-white">
      <div className="w-full max-w-md rounded-2xl border border-purple-400/20 bg-[#141824] p-8 shadow-2xl shadow-purple-950/20">
        <div className="mb-8 text-center">
          <h1 className="text-4xl font-bold tracking-wide text-yellow-400">
            LUNA WHEEL
          </h1>
          <p className="mt-2 text-sm font-normal tracking-wide text-yellow-200/80">
            Stay Connected. Just a Message Away.
          </p>

          <p className="mt-2 text-sm text-purple-300">
            LUNA WHEEL SUPPORT TEAM
          </p>

          <h2 className="mt-7 text-2xl font-semibold">
            Agent Login
          </h2>

          <p className="mt-2 text-sm text-gray-400">
            Sign in to access your shared support inbox.
          </p>
        </div>

        <form onSubmit={handleLogin} className="space-y-5">
          <div>
            <label className="mb-2 block text-sm font-medium">
              Agent Email
            </label>

            <input
              type="email"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter your registered email"
              autoComplete="username"
              required
              className="w-full rounded-lg border border-slate-600 bg-[#0d111b] px-4 py-3 outline-none focus:border-purple-400"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium">
              Password
            </label>

            <input
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              autoComplete="current-password"
              required
              className="w-full rounded-lg border border-slate-600 bg-[#0d111b] px-4 py-3 outline-none focus:border-purple-400"
            />
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-300">
            <input
              type="checkbox"
              checked={showPassword}
              onChange={(e) => setShowPassword(e.target.checked)}
            />
            Show password
          </label>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-purple-600 py-3 font-semibold transition hover:bg-purple-500 disabled:opacity-50"
          >
            {loading ? "Logging in..." : "Access Agent Dashboard"}
          </button>
        </form>

        {message && (
          <p className="mt-5 text-center text-sm text-red-400">
            {message}
          </p>
        )}

        <div className="mt-7 border-t border-white/10 pt-5 text-center">
          <Link
            href="/customer/login"
            className="text-sm text-gray-400 transition hover:text-white"
          >
            Return to customer login
          </Link>
        </div>
      </div>
    </main>
  );
}
