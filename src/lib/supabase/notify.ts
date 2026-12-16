// Save this file as: lib/notify.ts
//
// Shows a notification on this device. It uses the service worker when there
// is one, because phones (Android Chrome) do not allow `new Notification()`.

type LocalNotificationOptions = {
  tag?: string;
  url?: string;
  requireInteraction?: boolean;
};

export async function showLocalNotification(
  title: string,
  body: string,
  options: LocalNotificationOptions = {}
): Promise<boolean> {
  if (
    typeof window === "undefined" ||
    !("Notification" in window) ||
    Notification.permission !== "granted"
  ) {
    return false;
  }

  const notificationOptions = {
    body,
    tag: options.tag,
    requireInteraction: options.requireInteraction ?? false,
    data: { url: options.url ?? "/" },
    // Lets a new message with the same tag buzz the phone again.
    renotify: Boolean(options.tag),
    vibrate: [200, 100, 200],
  } as NotificationOptions;

  // 1) Service worker (works on phones and desktop).
  try {
    if ("serviceWorker" in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration) {
        await registration.showNotification(title, notificationOptions);
        return true;
      }
    }
  } catch (error) {
    console.warn("Service worker notification failed:", error);
  }

  // 2) Plain browser notification (desktop only). Never lets an error escape.
  try {
    new Notification(title, notificationOptions);
    return true;
  } catch (error) {
    console.warn("Browser notification failed:", error);
    return false;
  }
}