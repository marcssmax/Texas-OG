"use client";

import { useEffect, useState } from "react";

function sameKey(existing: ArrayBuffer | null, expected: Uint8Array) {
  if (!existing) return true;

  const current = new Uint8Array(existing);
  if (current.length !== expected.length) return false;

  for (let index = 0; index < current.length; index += 1) {
    if (current[index] !== expected[index]) return false;
  }

  return true;
}

export default function NotificationSetup() {
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);
  const [enabled, setEnabled] = useState(false);

  async function registerDevice() {
    if (
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !("Notification" in window) ||
      !window.isSecureContext
    ) {
      setStatus("Push notifications are not supported by this browser.");
      return;
    }

    if (Notification.permission !== "granted") {
      setStatus("Please allow notifications in your browser.");
      return;
    }

    setLoading(true);

    try {
      const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

      if (!publicKey) {
        throw new Error("Notification configuration is missing.");
      }

      const padding = "=".repeat((4 - (publicKey.length % 4)) % 4);
      const base64 = (publicKey + padding)
        .replace(/-/g, "+")
        .replace(/_/g, "/");

      const raw = window.atob(base64);
      const applicationServerKey = Uint8Array.from(
        raw,
        (char) => char.charCodeAt(0)
      );

      const registration = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;

      let subscription = await registration.pushManager.getSubscription();

      // A subscription created with a different key stops working.
      // Replace it so push messages can be delivered.
      if (
        subscription &&
        !sameKey(subscription.options?.applicationServerKey ?? null, applicationServerKey)
      ) {
        await subscription.unsubscribe();
        subscription = null;
      }

      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey,
        });
      }

      const response = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(subscription),
      });

      if (!response.ok) {
        let detail = "";

        try {
          const data = await response.json();
          detail = data?.detail || data?.error || "";
        } catch {
          // The server did not return readable details.
        }

        throw new Error(
          `Could not save this device's notification subscription.${
            detail ? ` (${detail})` : ` (code ${response.status})`
          }`
        );
      }

      setEnabled(true);
      setStatus("");
    } catch (error) {
      console.error("Notification setup failed:", error);
      setStatus(
        error instanceof Error
          ? error.message
          : "Could not enable notifications."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if ("Notification" in window && Notification.permission === "granted") {
      void registerDevice();
    }
  }, []);

  async function handleEnable() {
    if (!("Notification" in window)) {
      setStatus("Notifications are not supported by this browser.");
      return;
    }

    if (Notification.permission === "denied") {
      setStatus("Notifications are blocked. Please allow them in browser settings.");
      return;
    }

    if (Notification.permission === "default") {
      const permission = await Notification.requestPermission();

      if (permission !== "granted") {
        setStatus("Notification permission was not granted.");
        return;
      }
    }

    await registerDevice();
  }

  if (enabled) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={handleEnable}
        disabled={loading}
        className="rounded-xl border border-white/10 bg-[#202943] px-3 py-2 text-sm text-white hover:bg-white/10 disabled:opacity-50"
      >
        {loading ? "Enabling..." : "🔔 Enable notifications"}
      </button>

      {status && (
        <span role="status" className="text-xs text-white/70">
          {status}
        </span>
      )}
    </div>
  );
}