self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let data = {};

  try {
    data = event.data ? event.data.json() : {};
  } catch {
     data = {
      title: "Texas-OG",
      body: event.data ? event.data.text() : "You have a new message.",
    };
  
  }

  const type = data.type || "message";
  const title = data.title || "Texas-OG";
  const tag = data.tag || "texas-og-message";

  const options = {
    body: data.body || "You have a new message.",
       icon: "/texas-icon-192.png",
    badge: "/texas-icon-192.png",
    tag,
    renotify: true,
    silent: false,
    data: { url: data.url || "/" },
    vibrate: [200, 100, 200],
  };

  // Incoming call: stays on screen until dismissed, long ring-style vibration.
  if (type === "call") {
    options.requireInteraction = true;
    options.vibrate = [600, 300, 600, 300, 600, 300, 600];
    options.actions = [{ action: "answer", title: "Answer" }];
  }

  // The call was answered by someone else, or declined: replace the ringing
  // notification quietly and let it disappear on its own.
  const quietEnd = type === "call-answered" || type === "call-ended";

  if (quietEnd) {
    options.renotify = false;
    options.silent = true;
    options.requireInteraction = false;
  }

  event.waitUntil(
    (async () => {
      await self.registration.showNotification(title, options);

      if (quietEnd) {
        await new Promise((resolve) => setTimeout(resolve, 4000));
        const list = await self.registration.getNotifications({ tag });
        list.forEach((notification) => notification.close());
      }
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const targetUrl = new URL(
    event.notification.data?.url || "/",
    self.location.origin
  ).href;

  event.waitUntil(
    clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async (windowClients) => {
        for (const client of windowClients) {
          if (client.url.startsWith(self.location.origin) && "focus" in client) {
            try {
              await client.navigate(targetUrl);
            } catch {
              // Navigation can fail on some browsers; still bring the window forward.
            }
            return client.focus();
          }
        }

        return clients.openWindow(targetUrl);
      })
  );
});
