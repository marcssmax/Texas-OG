// Place at: app/page.tsx (or src/app/page.tsx)
import Link from "next/link";

export default function Home() {
  return (
    <main className="min-h-screen bg-[#090d18] text-white">
      <nav className="flex items-center justify-between border-b border-white/10 px-6 py-5">
        <h1 className="text-2xl font-bold tracking-tight">
          Game<span className="text-blue-400">book</span>
        </h1>
        <span className="text-sm text-gray-400">Customer Support Platform</span>
      </nav>

      <section className="mx-auto flex min-h-[75vh] max-w-5xl flex-col items-center justify-center px-6 text-center">
        <div className="mb-5 rounded-full border border-blue-400/30 bg-blue-400/10 px-4 py-2 text-sm text-blue-300">
          One platform. Every conversation.
        </div>

        <h2 className="max-w-3xl text-5xl font-bold leading-tight md:text-7xl">
          Conversations made
          <span className="text-blue-400"> simpler.</span>
        </h2>

        <p className="mt-6 max-w-xl text-gray-400">
          Gamebook brings your customers and support agents together
          in one secure messaging workspace.
        </p>

        <div className="mt-10 grid w-full max-w-3xl gap-5 md:grid-cols-3">
          {[
            {
              title: "Customer Portal",
              description: "Create an account and chat with our support team.",
              href: "/customer",
            },
            {
              title: "Agent Portal",
              description: "Manage assigned customers and conversations.",
              href: "/agent",
            },
            {
              title: "Admin Portal",
              description: "Manage agents, assignments and support operations.",
              href: "/admin/login",
            },
          ].map((portal) => (
            <Link
              key={portal.title}
              href={portal.href}
              className="rounded-2xl border border-white/10 bg-white/5 p-6 text-left transition hover:border-blue-400 hover:bg-white/10"
            >
              <h3 className="text-xl font-semibold">{portal.title}</h3>
              <p className="mt-3 text-sm leading-6 text-gray-400">
                {portal.description}
              </p>
              <p className="mt-6 text-sm font-semibold text-blue-400">
                Enter portal →
              </p>
            </Link>
          ))}
        </div>
      </section>

      <footer className="border-t border-white/10 px-6 py-6 text-center text-sm text-gray-500">
        © 2026 Gamebook. All rights reserved.
      </footer>
    </main>
  );
}