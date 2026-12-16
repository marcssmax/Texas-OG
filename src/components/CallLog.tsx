"use client";

export type CallLogOutcome = "missed" | "declined" | "completed";

export type CallLogData = {
  outcome: CallLogOutcome;
  seconds: number;
};

// Call logs are stored as chat messages shaped like: [[call|missed|0]]
const CALL_LOG_PATTERN = /^\[\[call\|(missed|declined|completed)\|(\d{1,6})\]\]$/;

export function parseCallLog(body: string): CallLogData | null {
  const match = CALL_LOG_PATTERN.exec(body.trim());
  if (!match) return null;

  return {
    outcome: match[1] as CallLogOutcome,
    seconds: Number(match[2]),
  };
}

export function formatCallDuration(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  if (minutes === 0) return `${seconds} sec`;
  if (seconds === 0) return `${minutes} min`;
  return `${minutes} min ${seconds} sec`;
}

function callLogTitle(outcome: CallLogOutcome, isOutgoing: boolean) {
  if (outcome === "completed") {
    return isOutgoing ? "Outgoing voice call" : "Incoming voice call";
  }
  if (outcome === "missed") {
    return isOutgoing ? "No answer" : "Missed voice call";
  }
  return isOutgoing ? "Call declined" : "Declined voice call";
}

// Short text for places that show a one-line preview (the inbox list).
export function callLogPreview(body: string, isOutgoing: boolean) {
  const log = parseCallLog(body);
  if (!log) return body;

  const title = callLogTitle(log.outcome, isOutgoing);

  return log.outcome === "completed"
    ? `📞 ${title} · ${formatCallDuration(log.seconds)}`
    : `📞 ${title}`;
}

type Props = {
  id: string;
  body: string;
  isOutgoing: boolean;
  createdAt: string;
};

export function CallLogRow({ id, body, isOutgoing, createdAt }: Props) {
  const log = parseCallLog(body);
  if (!log) return null;

  const title = callLogTitle(log.outcome, isOutgoing);
  const failed = log.outcome !== "completed";
  const missedIncoming = log.outcome === "missed" && !isOutgoing;

  const time = new Date(createdAt).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

  const subtitle =
    log.outcome === "completed"
      ? `${formatCallDuration(log.seconds)} · ${time}`
      : time;

  return (
    <div id={`message-${id}`} className="flex justify-center py-1">
      <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#242526]/95 px-4 py-2.5 shadow">
        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
            failed
              ? "bg-red-500/15 text-red-400"
              : "bg-emerald-500/15 text-emerald-400"
          }`}
        >
          <svg
            viewBox="0 0 24 24"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.8a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.84.58 2.8.7A2 2 0 0 1 22 16.92Z" />
          </svg>
        </div>

        <div className="min-w-0">
          <p
            className={`text-sm font-semibold ${
              missedIncoming ? "text-red-300" : "text-white"
            }`}
          >
            {title}
          </p>
          <p className="text-xs text-slate-400">{subtitle}</p>
        </div>
      </div>
    </div>
  );
}
