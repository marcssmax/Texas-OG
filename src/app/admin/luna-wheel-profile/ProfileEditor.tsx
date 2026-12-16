
"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type ProfileSettings = {
  display_name: string;
  profile_picture_url: string;
  profile_description: string;
  welcome_message: string;
};

export default function ProfileEditor() {
  const supabase = useMemo(() => createClient(), []);

  const [settings, setSettings] = useState<ProfileSettings>({
    display_name: "Luna Wheel",
    profile_picture_url: "",
    profile_description: "",
    welcome_message: "",
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    async function loadSettings() {
      const { data, error } = await supabase
        .from("portal_settings")
        .select("display_name, profile_picture_url, profile_description, welcome_message")
        .eq("id", 1)
        .maybeSingle();

      if (error) {
        setMessage(error.message);
      } else if (data) {
        setSettings({
          display_name: data.display_name || "Luna Wheel",
          profile_picture_url: data.profile_picture_url || "",
          profile_description: data.profile_description || "",
          welcome_message: data.welcome_message || "",
        });
      }

      setLoading(false);
    }

    loadSettings();
  }, [supabase]);

  function updateField(field: keyof ProfileSettings, value: string) {
    setSettings((previous) => ({
      ...previous,
      [field]: value,
    }));
  }

  async function saveSettings() {
    setSaving(true);
    setMessage("");

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      setMessage("Your session has expired. Please log in again.");
      setSaving(false);
      return;
    }

    const { error } = await supabase
      .from("portal_settings")
      .update({
        ...settings,
        updated_at: new Date().toISOString(),
        updated_by: user.id,
      })
      .eq("id", 1);

    setMessage(
      error ? error.message : "Luna Wheel profile updated successfully!"
    );

    setSaving(false);
  }

  if (loading) {
    return <p className="text-slate-400">Loading profile settings...</p>;
  }

  return (
    <div className="mt-8 rounded-xl bg-slate-900 p-6">
      <h2 className="mb-6 text-xl font-semibold">Edit Luna Wheel Profile</h2>

      <label className="mb-2 block text-sm text-slate-300">
        Display Name
      </label>
      <input
        value={settings.display_name}
        onChange={(e) => updateField("display_name", e.target.value)}
        className="mb-5 w-full rounded-lg bg-slate-800 p-3 text-white"
        placeholder="Luna Wheel"
      />

      <label className="mb-2 block text-sm text-slate-300">
        Profile Picture URL
      </label>
      <input
        value={settings.profile_picture_url}
        onChange={(e) => updateField("profile_picture_url", e.target.value)}
        className="mb-5 w-full rounded-lg bg-slate-800 p-3 text-white"
        placeholder="Paste image URL here"
      />

      {settings.profile_picture_url && (
        <img
          src={settings.profile_picture_url}
          alt="Luna Wheel profile preview"
          className="mb-5 h-24 w-24 rounded-full object-cover"
        />
      )}

      <label className="mb-2 block text-sm text-slate-300">
        About Description
      </label>
      <textarea
        value={settings.profile_description}
        onChange={(e) => updateField("profile_description", e.target.value)}
        rows={4}
        className="mb-5 w-full rounded-lg bg-slate-800 p-3 text-white"
        placeholder="Describe Luna Wheel..."
      />

      <label className="mb-2 block text-sm text-slate-300">
        Welcome Message
      </label>
      <textarea
        value={settings.welcome_message}
        onChange={(e) => updateField("welcome_message", e.target.value)}
        rows={4}
        className="mb-5 w-full rounded-lg bg-slate-800 p-3 text-white"
        placeholder="Write the welcome message..."
      />

      {message && (
        <p className="mb-4 rounded-lg bg-slate-800 p-3 text-sm">
          {message}
        </p>
      )}

      <button
        onClick={saveSettings}
        disabled={saving}
        className="rounded-lg bg-blue-600 px-6 py-3 font-medium hover:bg-blue-700 disabled:opacity-50"
      >
        {saving ? "Saving..." : "Save Profile Changes"}
      </button>
    </div>
  );
}
