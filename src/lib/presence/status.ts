export type PresenceRecord = {
  last_seen_at: string;
};

export function isOnline(
  presence: PresenceRecord | null | undefined
): boolean {
  if (!presence) return false;

  const lastSeen = new Date(presence.last_seen_at).getTime();

  if (!Number.isFinite(lastSeen)) return false;

  return Date.now() - lastSeen < 90000;
}

export function formatLastSeen(lastSeenAt: string): string {
  const elapsed = Math.max(
    0,
    Date.now() - new Date(lastSeenAt).getTime()
  );

  const minutes = Math.floor(elapsed / 60000);

  if (minutes < 1) return "Last seen just now";
  if (minutes === 1) return "Last seen 1 minute ago";
  if (minutes < 60) return `Last seen ${minutes} minutes ago`;

  const hours = Math.floor(minutes / 60);

  if (hours === 1) return "Last seen 1 hour ago";
  if (hours < 24) return `Last seen ${hours} hours ago`;

  const days = Math.floor(hours / 24);

  return days === 1
    ? "Last seen 1 day ago"
    : `Last seen ${days} days ago`;
}
