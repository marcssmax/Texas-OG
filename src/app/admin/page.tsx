
import { createClient } from "../lib/supabase/server";
import { redirect } from "next/navigation";
import Link from "next/link";

export const instant = false;

export default async function AdminDashboard() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/admin/login");
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("username, role, is_main_admin")
    .eq("id", user.id)
    .single();

  if (
    error ||
    !profile ||
    profile.role !== "admin" ||
    profile.is_main_admin !== true
  ) {
    redirect("/customer");
  }

  const { count: customerCount } = await supabase
    .from("profiles")
    .select("*", { count: "exact", head: true })
    .eq("role", "customer");

  const { count: agentCount } = await supabase
    .from("profiles")
    .select("*", { count: "exact", head: true })
    .eq("role", "agent");

  const { count: conversationCount } = await supabase
    .from("conversations")
    .select("*", { count: "exact", head: true });

  return (
    <main className="min-h-screen bg-[#090b12] text-white">

      {/* Desktop Sidebar */}
      <aside className="fixed left-0 top-0 hidden h-screen w-64 border-r border-white/10 bg-[#10131d] p-6 md:block">
        <h1 className="text-2xl font-bold text-yellow-400">
          GAMEBOOK
        </h1>

        <p className="mt-1 text-xs text-gray-500">
          Administration Panel
        </p>

        <nav className="mt-12 space-y-3">
          <Link
            href="/admin"
            className="block rounded-xl bg-yellow-400/10 px-4 py-3 text-yellow-400"
          >
            Dashboard
          </Link>

          <Link
            href="/admin/conversations"
            className="block rounded-xl px-4 py-3 text-gray-400 transition hover:bg-yellow-400/10 hover:text-yellow-400"
          >
            Conversations
          </Link>

          <Link
            href="/admin/luna-wheel-profile"
            className="block rounded-xl px-4 py-3 text-gray-400 transition hover:bg-yellow-400/10 hover:text-yellow-400"
          >
            Luna Wheel Profile
          </Link>

          <Link
            href="/content-management"
            className="block rounded-xl px-4 py-3 text-gray-400 transition hover:bg-yellow-400/10 hover:text-yellow-400"
          >
            Notes & Announcements
          </Link>
        </nav>
      </aside>

      {/* Main Dashboard */}
      <section className="min-h-screen p-4 sm:p-6 md:ml-64 md:p-10">

        {/* Header */}
        <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-bold tracking-[0.2em] text-yellow-400">
              GAMEBOOK ADMINISTRATION
            </p>

            <h2 className="mt-2 text-2xl font-bold sm:text-3xl">
              Admin Dashboard
            </h2>

            <p className="mt-2 text-sm text-gray-400">
              Welcome back, {profile.username}.
            </p>
          </div>

          <div className="flex items-center justify-between gap-3 sm:justify-end">
            <div className="rounded-xl border border-yellow-400/30 bg-yellow-400/10 px-3 py-2 sm:px-4 sm:py-3">
              <p className="text-[10px] text-yellow-400">
                ACCOUNT ROLE
              </p>

              <p className="text-sm font-semibold">
                Main Admin
              </p>
            </div>

            <form action="/api/auth/logout" method="POST">
              <button
                type="submit"
                className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-400 transition hover:bg-red-500/20"
              >
                Sign Out
              </button>
            </form>
          </div>
        </header>

        {/* Statistics */}
        <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-5">
          <StatCard
            title="Total Customers"
            value={customerCount ?? 0}
          />

          <StatCard
            title="Active Agents"
            value={agentCount ?? 0}
          />

          <StatCard
            title="Total Conversations"
            value={conversationCount ?? 0}
          />
        </div>

        {/* Mobile and Desktop Navigation */}
        <div className="mt-8">
          <div>
            <h3 className="text-xl font-semibold">
              Administration Center
            </h3>

            <p className="mt-2 text-sm text-gray-400">
              Manage your Gamebook platform from one place.
            </p>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">

            <DashboardLink
              href="/admin/conversations"
              icon="💬"
              title="Conversations"
              description="Monitor and respond to customer conversations."
            />

            <DashboardLink
              href="/admin/luna-wheel-profile"
              icon="🎡"
              title="Luna Wheel Profile"
              description="Manage the customer-facing support profile."
            />

            <DashboardLink
              href="/content-management"
              icon="📢"
              title="Notes & Announcements"
              description="Create and manage customer-facing updates."
            />
            <DashboardLink
  href="/admin/message-management"
  icon="💬"
  title="Message Management"
  description="Manage welcome messages, automated replies, and support templates."
/>

          </div>
        </div>

        {/* Admin Information */}
        <div className="mt-8 rounded-2xl border border-yellow-400/20 bg-[#141824] p-5 sm:p-6">
          <p className="text-xs font-bold tracking-widest text-yellow-400">
            MAIN ADMIN ACCESS
          </p>

          <h3 className="mt-3 text-lg font-semibold">
            Full Platform Administration
          </h3>

          <p className="mt-2 text-sm leading-6 text-gray-400">
            You are signed in as the Main Admin. You have access to
            the available administration tools and platform controls.
          </p>
        </div>

        <p className="mt-10 pb-4 text-center text-xs text-gray-600">
          GAMEBOOK ADMINISTRATION SYSTEM
        </p>

      </section>
    </main>
  );
}

function StatCard({
  title,
  value,
}: {
  title: string;
  value: number;
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-[#141824] p-5 sm:p-6">
      <p className="text-sm text-gray-400">
        {title}
      </p>

      <p className="mt-3 text-3xl font-bold text-yellow-400 sm:text-4xl">
        {value}
      </p>
    </div>
  );
}

function DashboardLink({
  href,
  icon,
  title,
  description,
}: {
  href: string;
  icon: string;
  title: string;
  description: string;
}) {
  return (
    <Link
      href={href}
      className="group rounded-2xl border border-white/10 bg-[#141824] p-5 transition hover:border-yellow-400/40 hover:bg-[#191e2c] sm:p-6"
    >
      <div className="flex items-start justify-between">
        <span className="text-3xl">{icon}</span>

        <span className="text-lg text-gray-500 transition group-hover:translate-x-1 group-hover:text-yellow-400">
          →
        </span>
      </div>

      <h4 className="mt-5 font-semibold text-white">
        {title}
      </h4>

      <p className="mt-2 text-sm leading-6 text-gray-400">
        {description}
      </p>
    </Link>
  );
}
