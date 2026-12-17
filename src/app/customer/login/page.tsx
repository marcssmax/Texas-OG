
"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";

export default function CustomerLogin() {
  useEffect(() => {
    const supabase = createClient();

    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        window.location.replace("/customer");
      }
    });
  }, []);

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
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const result = await response.json();

      if (!response.ok) {
        setMessage(result.error || "Login failed.");
        return;
      }

      window.location.replace("/customer");
    } catch {
      setMessage("Unable to connect. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
<main className="min-h-screen bg-[#090d18] flex items-center justify-center px-4 py-10 text-white">
      {/* Black Login Card */}
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-black p-8 shadow-2xl">

        {/* Header */}
        <div className="mb-8 text-center">
          <h1 className="text-4xl font-bold tracking-wide text-[#B7E49A]">
            TEXAS-OG
          </h1>

          <p className="mt-2 text-sm font-normal tracking-wide text-[#B7E49A]">
            Stay Connected. Just a Message Away.
          </p>

          <p className="mt-2 text-[#DCE8D0]">
            Welcome back! Log in to your account.
          </p>
        </div>

        {/* Login Form */}
        <form onSubmit={handleLogin} className="space-y-5">

          {/* Username */}
          <div>
            <label className="mb-2 block text-sm font-medium text-white">
              Username
            </label>

            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter your username"
              autoComplete="username"
              required
              className="w-full rounded-lg border border-[#687454] bg-[#090D08] px-4 py-3 text-white outline-none placeholder:text-gray-400 focus:border-[#B7E49A] focus:ring-1 focus:ring-[#B7E49A]"
            />
          </div>

          {/* Password */}
          <div>
            <label className="mb-2 block text-sm font-medium text-white">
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
            {loading ? "Logging in..." : "Log In"}
          </button>

        </form>

        {/* Error Message */}
        {message && (
          <p className="mt-5 text-center text-sm text-red-400">
            {message}
          </p>
        )}

        {/* Signup Link */}
        <p className="mt-6 text-center text-sm text-[#DCE8D0]">
          Don't have an account?{" "}
          <Link
            href="/customer/signup"
            className="font-medium text-[#B7E49A] hover:underline"
          >
            Create Account
          </Link>
        </p>

      </div>
    </main>
  );
}
