"use client";

import { useState } from "react";
import Link from "next/link";

export default function AdminLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setLoading(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          username: email,
          password,
          mode: "admin",
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        setMessage(result.error || "Login failed.");
        return;
      }

      window.location.href = result.redirectTo || "/admin";
    } catch {
      setMessage("Unable to connect. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#090b12] px-4 py-10 text-white">
      <div className="w-full max-w-md rounded-2xl border border-yellow-400/20 bg-[#141824] p-8 shadow-2xl shadow-yellow-950/20">
        <div className="mb-8 text-center">
          <h1 className="text-4xl font-bold tracking-wide text-yellow-400">
            Texas-OG
          </h1>
          <p className="mt-2 text-sm text-yellow-200/80">
            Administration Portal
          </p>
          <h2 className="mt-7 text-2xl font-semibold">Admin Login</h2>
          <p className="mt-2 text-sm text-gray-400">
            Sign in with your main administrator account.
          </p>
        </div>

        <form onSubmit={handleLogin} className="space-y-5">
          <div>
            <label htmlFor="admin-email" className="mb-2 block text-sm font-medium">
              Admin Email
            </label>
            <input
              id="admin-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="Enter your administrator email"
              autoComplete="username"
              required
              className="w-full rounded-lg border border-slate-600 bg-[#0d111b] px-4 py-3 outline-none focus:border-yellow-400"
            />
          </div>

          <div>
            <label htmlFor="admin-password" className="mb-2 block text-sm font-medium">
              Password
            </label>
            <input
              id="admin-password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter your password"
              autoComplete="current-password"
              required
              className="w-full rounded-lg border border-slate-600 bg-[#0d111b] px-4 py-3 outline-none focus:border-yellow-400"
            />
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-300">
            <input
              type="checkbox"
              checked={showPassword}
              onChange={(event) => setShowPassword(event.target.checked)}
            />
            Show password
          </label>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-yellow-500 py-3 font-semibold text-black transition hover:bg-yellow-400 disabled:opacity-50"
          >
            {loading ? "Logging in..." : "Access Admin Dashboard"}
          </button>
        </form>

        {message && (
          <p role="alert" className="mt-5 text-center text-sm text-red-400">
            {message}
          </p>
        )}

        <div className="mt-7 border-t border-white/10 pt-5 text-center">
          <Link
            href="/"
            className="text-sm text-gray-400 transition hover:text-white"
          >
            Return to Texas OG
          </Link>
        </div>
      </div>
    </main>
  );
}
