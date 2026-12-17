
"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function MessageManager() {
  const supabase = createClient();

  const [welcomeMessage, setWelcomeMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
const [templates, setTemplates] = useState<any[]>([]);
const [templatesLoading, setTemplatesLoading] = useState(true);
const [activeCategory, setActiveCategory] = useState<
  "automated_reply" | "support_template"
>("automated_reply");
const [templateTitle, setTemplateTitle] = useState("");
const [templateMessage, setTemplateMessage] = useState("");
const [editingId, setEditingId] = useState<string | null>(null);
const [templateSaving, setTemplateSaving] = useState(false);

  useEffect(() => {
    async function loadWelcomeMessage() {
      const { data, error } = await supabase
        .from("portal_settings")
        .select("welcome_message")
        .eq("id", 1)
        .maybeSingle();

      if (error) {
        setStatus("Could not load the welcome message.");
      } else {
        setWelcomeMessage(data?.welcome_message ?? "");
      }

      setLoading(false);
    }

    loadWelcomeMessage();
  }, []);

  useEffect(() => {
    async function loadTemplates() {
      setTemplatesLoading(true);

      const { data, error } = await supabase
        .from("message_templates")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) {
        setStatus("Could not load message templates.");
      } else {
        setTemplates(data ?? []);
      }

      setTemplatesLoading(false);
    }

    loadTemplates();
  }, []);

  async function saveTemplate() {
    const title = templateTitle.trim();
    const message = templateMessage.trim();

    if (!title || !message) {
      setStatus("Please enter both a title and a message.");
      return;
    }

    setTemplateSaving(true);
    setStatus("");

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      setStatus("Please sign in again.");
      setTemplateSaving(false);
      return;
    }

    const values = {
      title,
      message,
      category: activeCategory,
      updated_by: user.id,
      updated_at: new Date().toISOString(),
    };

    const result = editingId
      ? await supabase
          .from("message_templates")
          .update(values)
          .eq("id", editingId)
      : await supabase
          .from("message_templates")
          .insert({ ...values, created_by: user.id });

    if (result.error) {
      setStatus("Could not save template. Please try again.");
    } else {
      setTemplateTitle("");
      setTemplateMessage("");
      setEditingId(null);
      setStatus("Template saved successfully.");

      const { data } = await supabase
        .from("message_templates")
        .select("*")
        .order("created_at", { ascending: false });

      setTemplates(data ?? []);
    }

    setTemplateSaving(false);
  }

  function editTemplate(template: any) {
    setActiveCategory(template.category);
    setTemplateTitle(template.title);
    setTemplateMessage(template.message);
    setEditingId(template.id);
    setStatus("");
  }

  async function toggleTemplatePublished(template: any) {
    const { error } = await supabase
      .from("message_templates")
      .update({
        is_published: !template.is_published,
        updated_at: new Date().toISOString(),
      })
      .eq("id", template.id);

    if (error) {
      setStatus("Could not update publishing status.");
      return;
    }

    setTemplates((current) =>
      current.map((item) =>
        item.id === template.id
          ? { ...item, is_published: !template.is_published }
          : item
      )
    );
  }

  async function deleteTemplate(id: string) {
    const confirmed = window.confirm(
      "Are you sure you want to delete this template?"
    );

    if (!confirmed) return;

    const { error } = await supabase
      .from("message_templates")
      .delete()
      .eq("id", id);

    if (error) {
      setStatus("Could not delete template.");
      return;
    }

    setTemplates((current) =>
      current.filter((item) => item.id !== id)
    );

    if (editingId === id) {
      setEditingId(null);
      setTemplateTitle("");
      setTemplateMessage("");
    }

    setStatus("Template deleted.");
  }


  async function saveWelcomeMessage() {
    setSaving(true);
    setStatus("");

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      setStatus("Please sign in again.");
      setSaving(false);
      return;
    }

    const { error } = await supabase
      .from("portal_settings")
      .update({
        welcome_message: welcomeMessage,
        updated_at: new Date().toISOString(),
        updated_by: user.id,
      })
      .eq("id", 1);

    if (error) {
      setStatus("Failed to save. Please try again.");
    } else {
      setStatus("Welcome message saved successfully.");
    }

    setSaving(false);
  }

  return (
    <main className="min-h-screen bg-[#090b12] px-4 py-6 text-white sm:px-6 sm:py-10">
      <div className="mx-auto max-w-4xl">

        <a
          href="/admin"
          className="text-sm text-yellow-400 hover:text-yellow-300"
        >
          ← Back to Admin Dashboard
        </a>

        <header className="mt-6">
          <p className="text-xs font-bold tracking-[0.2em] text-yellow-400">
            TEXAS OG ADMINISTRATION
          </p>

          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">
            Message Management
          </h1>

          <p className="mt-2 text-sm text-gray-400">
            Manage predefined messages used by your customer support system.
          </p>
        </header>

        <section className="mt-8 rounded-2xl border border-white/10 bg-[#141824] p-4 sm:p-6">
          <div>
            <p className="text-xs font-bold tracking-widest text-yellow-400">
              SECTION 01
            </p>

            <h2 className="mt-2 text-lg font-semibold">
              Welcome Message
            </h2>

            <p className="mt-1 text-sm text-gray-400">
              The message customers see when they enter the support portal.
            </p>
          </div>

          {loading ? (
            <p className="mt-6 text-sm text-gray-400">
              Loading welcome message...
            </p>
          ) : (
            <>
              <textarea
                value={welcomeMessage}
                onChange={(event) => setWelcomeMessage(event.target.value)}
                rows={6}
                placeholder="Write your customer welcome message..."
                className="mt-5 w-full resize-y rounded-xl border border-white/10 bg-[#090b12] p-4 text-sm leading-6 text-white outline-none transition focus:border-yellow-400"
              />

              <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-gray-500">
                  Changes update the existing portal welcome message.
                </p>

                <button
                  type="button"
                  onClick={saveWelcomeMessage}
                  disabled={saving || loading}
                  className="rounded-xl bg-yellow-400 px-5 py-3 text-sm font-bold text-black transition hover:bg-yellow-300 disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Save Welcome Message"}
                </button>
              </div>

              {status && (
                <p className="mt-4 text-sm text-gray-300">
                  {status}
                </p>
              )}
            </>
          )}
        </section>

        {/* Template Management */}
        <section className="mt-6 rounded-2xl border border-white/10 bg-[#141824] p-4 sm:p-6">
          <p className="text-xs font-bold tracking-widest text-yellow-400">
            SECTION 02
          </p>

          <h2 className="mt-2 text-lg font-semibold">
            Predefined Message Templates
          </h2>

          <p className="mt-1 text-sm text-gray-400">
            Create and manage automated replies and reusable support messages.
          </p>

          <div className="mt-5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveCategory("automated_reply");
                setEditingId(null);
                setTemplateTitle("");
                setTemplateMessage("");
              }}
              className={`rounded-xl px-3 py-3 text-sm font-semibold ${
                activeCategory === "automated_reply"
                  ? "bg-yellow-400 text-black"
                  : "bg-[#090b12] text-gray-400"
              }`}
            >
              Automated Replies
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveCategory("support_template");
                setEditingId(null);
                setTemplateTitle("");
                setTemplateMessage("");
              }}
              className={`rounded-xl px-3 py-3 text-sm font-semibold ${
                activeCategory === "support_template"
                  ? "bg-yellow-400 text-black"
                  : "bg-[#090b12] text-gray-400"
              }`}
            >
              Support Templates
            </button>
          </div>

          <div className="mt-6 rounded-xl border border-white/10 bg-[#090b12] p-4">
            <h3 className="font-semibold">
              {editingId ? "Edit Template" : "Create New Template"}
            </h3>

            <input
              value={templateTitle}
              onChange={(event) => setTemplateTitle(event.target.value)}
              placeholder="Template title"
              className="mt-4 w-full rounded-xl border border-white/10 bg-[#141824] px-4 py-3 text-sm text-white outline-none focus:border-yellow-400"
            />

            <textarea
              value={templateMessage}
              onChange={(event) => setTemplateMessage(event.target.value)}
              placeholder="Write your predefined message..."
              rows={5}
              className="mt-3 w-full resize-y rounded-xl border border-white/10 bg-[#141824] p-4 text-sm leading-6 text-white outline-none focus:border-yellow-400"
            />

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={saveTemplate}
                disabled={templateSaving}
                className="rounded-xl bg-yellow-400 px-5 py-3 text-sm font-bold text-black disabled:opacity-50"
              >
                {templateSaving ? "Saving..." : editingId ? "Update Template" : "Create Template"}
              </button>

              {editingId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setTemplateTitle("");
                    setTemplateMessage("");
                  }}
                  className="rounded-xl border border-white/10 px-5 py-3 text-sm text-gray-300"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>

          <div className="mt-6">
            <h3 className="font-semibold">
              Existing Templates
            </h3>

            {templatesLoading ? (
              <p className="mt-4 text-sm text-gray-400">Loading templates...</p>
            ) : templates.filter((item) => item.category === activeCategory).length === 0 ? (
              <p className="mt-4 rounded-xl bg-[#090b12] p-4 text-sm text-gray-500">
                No templates in this category yet.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                {templates
                  .filter((item) => item.category === activeCategory)
                  .map((template) => (
                    <div
                      key={template.id}
                      className="rounded-xl border border-white/10 bg-[#090b12] p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="font-semibold">{template.title}</h4>

                        <span className={`rounded-full px-3 py-1 text-xs ${
                          template.is_published
                            ? "bg-green-500/10 text-green-400"
                            : "bg-gray-500/10 text-gray-400"
                        }`}>
                          {template.is_published ? "Published" : "Draft"}
                        </span>
                      </div>

                      <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-gray-400">
                        {template.message}
                      </p>

                      <div className="mt-4 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => editTemplate(template)}
                          className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white"
                        >
                          Edit
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleTemplatePublished(template)}
                          className="rounded-lg border border-white/10 px-3 py-2 text-xs text-yellow-400"
                        >
                          {template.is_published ? "Deactivate" : "Publish"}
                        </button>

                        <button
                          type="button"
                          onClick={() => deleteTemplate(template.id)}
                          className="rounded-lg border border-red-500/20 px-3 py-2 text-xs text-red-400"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </section>

      </div>
    </main>
  );
}
