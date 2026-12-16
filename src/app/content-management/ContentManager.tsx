
"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type ContentItem = {
  id: string;
  title: string;
  description: string;
  is_published: boolean;
  icon?: string | null;
  sort_order?: number;
};

export default function ContentManager({
  username,
  isMainAdmin,
  canManageNotes,
  canManageAnnouncements,
  canManageSupportInfo,
}: {
  username: string;
  isMainAdmin: boolean;
  canManageNotes: boolean;
  canManageAnnouncements: boolean;
  canManageSupportInfo: boolean;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [section, setSection] = useState("notes");
  const [notes, setNotes] = useState<ContentItem[]>([]);
  const [announcements, setAnnouncements] = useState<ContentItem[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  async function loadContent() {
    setLoading(true);

    const [notesResult, announcementsResult] = await Promise.all([
      supabase.from("portal_notes").select("*").order("sort_order"),
      supabase.from("portal_announcements").select("*").order("created_at", { ascending: false }),
    ]);

    if (notesResult.data) setNotes(notesResult.data);
    if (announcementsResult.data) setAnnouncements(announcementsResult.data);

    setLoading(false);
  }

  useEffect(() => {
    loadContent();
  }, []);

  const isNotes = section === "notes";
  const canManage = isNotes ? canManageNotes : canManageAnnouncements;
  const items = isNotes ? notes : announcements;

  function resetForm() {
    setTitle("");
    setDescription("");
    setEditingId(null);
  }

  async function saveContent() {const { data: { user }, error: authError } =
  await supabase.auth.getUser();

console.log("CONTENT MANAGER AUTH:", {
  userId: user?.id,
  authError: authError?.message,
});
    if (!title.trim() || !description.trim()) {
      setMessage("Please enter both a title and description.");
      return;
    }

    const table = isNotes ? "portal_notes" : "portal_announcements";

    const values = isNotes
      ? { title, description, is_published: false }
      : { title, description, is_published: false };

    const result = editingId
      ? await supabase.from(table).update(values).eq("id", editingId)
      : await supabase.from(table).insert(values);

    if (result.error) {
      setMessage(result.error.message);
      return;
    }

    setMessage("Saved successfully!");
    resetForm();
    await loadContent();
  }

  async function togglePublished(item: ContentItem) {
    const table = isNotes ? "portal_notes" : "portal_announcements";

    const { error } = await supabase
      .from(table)
      .update({ is_published: !item.is_published })
      .eq("id", item.id);

    setMessage(error ? error.message : "Publication status updated.");
    await loadContent();
  }

  async function deleteContent(id: string) {
    if (!window.confirm("Are you sure you want to delete this item?")) return;

    const table = isNotes ? "portal_notes" : "portal_announcements";
    const { error } = await supabase.from(table).delete().eq("id", id);

    setMessage(error ? error.message : "Deleted successfully.");
    await loadContent();
  }

  function editContent(item: ContentItem) {
    setTitle(item.title);
    setDescription(item.description);
    setEditingId(item.id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <main className="min-h-screen bg-slate-950 p-4 text-white md:p-8">
      <div className="mx-auto max-w-5xl">
        <a href="/agent" className="text-sm text-blue-400">← Back to Inbox</a>

        <h1 className="mt-5 text-3xl font-bold">Content Management</h1>
        <p className="mt-2 text-slate-400">
          Welcome, {username}. Manage customer-facing content.
        </p>

        <div className="mt-6 flex flex-wrap gap-3">
          {canManageNotes && (
            <button onClick={() => { setSection("notes"); resetForm(); }}
              className={`rounded-lg px-4 py-3 ${isNotes ? "bg-blue-600" : "bg-slate-800"}`}>
              Short Notes
            </button>
          )}

          {canManageAnnouncements && (
            <button onClick={() => { setSection("announcements"); resetForm(); }}
              className={`rounded-lg px-4 py-3 ${!isNotes && section === "announcements" ? "bg-blue-600" : "bg-slate-800"}`}>
              Announcements
            </button>
          )}

          {canManageSupportInfo && (
            <button onClick={() => setSection("support")}
              className={`rounded-lg px-4 py-3 ${section === "support" ? "bg-blue-600" : "bg-slate-800"}`}>
              Support Information
            </button>
          )}
        </div>

        {message && (
          <p className="mt-5 rounded-lg bg-slate-800 p-3 text-sm">{message}</p>
        )}

        {section === "support" ? (
          <div className="mt-6 rounded-xl bg-slate-900 p-6">
            <h2 className="text-xl font-semibold">Support Information</h2>
            <p className="mt-2 text-slate-400">
              The support information editor will be connected after we set up its database structure.
            </p>
          </div>
        ) : (
          <>
            {canManage && (
              <div className="mt-6 rounded-xl bg-slate-900 p-5">
                <h2 className="mb-4 text-xl font-semibold">
                  {editingId ? "Edit Content" : isNotes ? "Create Short Note" : "Create Announcement"}
                </h2>

                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Enter title"
                  className="mb-3 w-full rounded-lg bg-slate-800 p-3 outline-none"
                />

                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Write your content here..."
                  rows={4}
                  className="mb-3 w-full rounded-lg bg-slate-800 p-3 outline-none"
                />

                <div className="flex gap-3">
                  <button onClick={saveContent}
                    className="rounded-lg bg-blue-600 px-5 py-3">
                    {editingId ? "Update" : "Save"}
                  </button>

                  {editingId && (
                    <button onClick={resetForm}
                      className="rounded-lg bg-slate-700 px-5 py-3">
                      Cancel
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="mt-6">
              <h2 className="mb-4 text-xl font-semibold">
                Existing {isNotes ? "Short Notes" : "Announcements"}
              </h2>

              {loading ? (
                <p className="text-slate-400">Loading content...</p>
              ) : items.length === 0 ? (
                <p className="rounded-lg bg-slate-900 p-5 text-slate-400">
                  No content created yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {items.map((item) => (
                    <div key={item.id} className="rounded-xl bg-slate-900 p-5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <h3 className="font-semibold">{item.title}</h3>
                        <span className={item.is_published ? "text-green-400" : "text-yellow-400"}>
                          {item.is_published ? "Published" : "Draft"}
                        </span>
                      </div>

                      <p className="mt-2 whitespace-pre-wrap text-sm text-slate-400">
                        {item.description}
                      </p>

                      {canManage && (
                        <div className="mt-4 flex flex-wrap gap-2">
                          <button onClick={() => editContent(item)}
                            className="rounded bg-slate-700 px-3 py-2 text-sm">
                            Edit
                          </button>
                          <button onClick={() => togglePublished(item)}
                            className="rounded bg-blue-700 px-3 py-2 text-sm">
                            {item.is_published ? "Unpublish" : "Publish"}
                          </button>
                          <button onClick={() => deleteContent(item.id)}
                            className="rounded bg-red-700 px-3 py-2 text-sm">
                            Delete
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </main>
  );
}
