"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { showLocalNotification } from "@/lib/supabase/notify";

export type CallState = "idle" | "calling" | "incoming" | "connecting" | "connected";
export type CallOutcome = "missed" | "declined" | "completed";

// What an agent needs to call a customer.
export type CallTarget = {
  conversationId: string;
  customerId: string;
  customerName: string;
};

// Customers call the agents through this shared channel.
const LOBBY = "gamebook-call-lobby";

// Agents call one customer through that customer's own channel.
const personalChannelName = (customerId: string) => `call-user-${customerId}`;

// How long a call rings before it gives up (30 seconds is about 10 rings).
const RING_TIMEOUT_MS = 30_000;
const CONNECT_TIMEOUT_MS = 20_000;
const INVITE_REPEAT_MS = 3_000;
const IGNORE_CALL_MS = 120_000;

// STUN works on most networks. For mobile data / strict firewalls, add a TURN server
// by setting NEXT_PUBLIC_TURN_URL, NEXT_PUBLIC_TURN_USERNAME, NEXT_PUBLIC_TURN_CREDENTIAL.
const ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  ...(process.env.NEXT_PUBLIC_TURN_URL
    ? [
        {
          urls: process.env.NEXT_PUBLIC_TURN_URL,
          username: process.env.NEXT_PUBLIC_TURN_USERNAME,
          credential: process.env.NEXT_PUBLIC_TURN_CREDENTIAL,
        } as RTCIceServer,
      ]
    : []),
];

// Tells the server to send (or update) a push notification about this call.
function notifyCall(
  action: "start" | "cancel" | "answered" | "declined",
  conversationId: string
) {
  void fetch("/api/push/call", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ conversationId, action }),
    keepalive: true,
  }).catch(() => {});
}

// Removes the "Incoming call" banner from this device once it is handled.
function closeCallNotifications(conversationId: string | null) {
  if (
    !conversationId ||
    typeof navigator === "undefined" ||
    !("serviceWorker" in navigator)
  ) {
    return;
  }

  navigator.serviceWorker
    .getRegistration()
    .then((registration) =>
      registration?.getNotifications({ tag: `gamebook-call-${conversationId}` })
    )
    .then((list) => list?.forEach((notification) => notification.close()))
    .catch(() => {});
}

// One shared audio context, unlocked by the first click or key press on the page.
let sharedAudioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!sharedAudioContext) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    try {
      sharedAudioContext = new Ctx();
    } catch {
      return null;
    }
  }
  return sharedAudioContext;
}

type Params = {
  userId: string | null;
  role: "customer" | "agent";
  conversationId?: string | null; // customer only: their own conversation
  myName: string;
  peerLabel?: string; // what the customer sees, e.g. "Luna Wheel"
};

export function useCall({
  userId,
  role,
  conversationId = null,
  myName,
  peerLabel = "Support",
}: Params) {
  const supabase = useMemo(() => createClient(), []);

  const [state, setState] = useState<CallState>("idle");
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [peerName, setPeerName] = useState(peerLabel);

  const lobbyRef = useRef<RealtimeChannel | null>(null);
  const lobbyReadyRef = useRef(false);
  const personalRef = useRef<RealtimeChannel | null>(null); // customer: listens for agent calls
  const dialRef = useRef<RealtimeChannel | null>(null); // agent: rings one customer
  const callChRef = useRef<RealtimeChannel | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localRef = useRef<MediaStream | null>(null);
  const stateRef = useRef<CallState>("idle");
  const convRef = useRef<string | null>(null);
  const callIdRef = useRef<string | null>(null);
  const callerIdRef = useRef<string | null>(null);
  const isCallerRef = useRef(false);
  const connectedAtRef = useRef<number | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inviteTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const ignoredCallsRef = useRef<Map<string, number>>(new Map());
  const loggedCallsRef = useRef<Set<string>>(new Set());

  // Latest values, readable from inside long-lived handlers.
  const peerLabelRef = useRef(peerLabel);
  const myNameRef = useRef(myName);
  const conversationIdRef = useRef(conversationId);

  useEffect(() => {
    peerLabelRef.current = peerLabel;
    myNameRef.current = myName;
    conversationIdRef.current = conversationId;
  }, [peerLabel, myName, conversationId]);

  const updateState = useCallback((next: CallState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const sendOn = useCallback(
    (
      channel: RealtimeChannel | null,
      event: string,
      payload: Record<string, unknown> = {}
    ) => {
      void channel?.send({
        type: "broadcast",
        event,
        payload: { ...payload, from: userId },
      });
    },
    [userId]
  );

  // Messages on the private audio channel of this call.
  const callSend = useCallback(
    (event: string, payload: Record<string, unknown> = {}) =>
      sendOn(callChRef.current, event, payload),
    [sendOn]
  );

  // Caller to callee: ring, cancel.
  const ringSend = useCallback(
    (event: string, payload: Record<string, unknown> = {}) =>
      sendOn(role === "customer" ? lobbyRef.current : dialRef.current, event, payload),
    [sendOn, role]
  );

  // Callee to caller: declined.
  const replySend = useCallback(
    (event: string, payload: Record<string, unknown> = {}) =>
      sendOn(role === "agent" ? lobbyRef.current : personalRef.current, event, payload),
    [sendOn, role]
  );

  const cleanup = useCallback(() => {
    closeCallNotifications(convRef.current);

    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;

    if (inviteTimerRef.current) clearInterval(inviteTimerRef.current);
    inviteTimerRef.current = null;

    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }

    localRef.current?.getTracks().forEach((track) => track.stop());
    localRef.current = null;
    pendingIceRef.current = [];

    if (callChRef.current) {
      void supabase.removeChannel(callChRef.current);
      callChRef.current = null;
    }

    if (dialRef.current) {
      void supabase.removeChannel(dialRef.current);
      dialRef.current = null;
    }

    convRef.current = null;
    callIdRef.current = null;
    callerIdRef.current = null;
    isCallerRef.current = false;
    connectedAtRef.current = null;

    setRemoteStream(null);
    setMuted(false);
    setSeconds(0);
    updateState("idle");
  }, [supabase, updateState]);

  // Saves this call (missed, declined or finished) into the chat history.
  const reportCall = useCallback((outcome: CallOutcome) => {
    const cid = convRef.current;
    const callId = callIdRef.current;
    const callerId = callerIdRef.current;

    if (!cid || !callId || !callerId) return;
    if (loggedCallsRef.current.has(callId)) return;
    loggedCallsRef.current.add(callId);

    const talkSeconds =
      outcome === "completed" && connectedAtRef.current
        ? Math.max(0, Math.round((Date.now() - connectedAtRef.current) / 1000))
        : 0;

    void fetch("/api/calls/log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        conversationId: cid,
        callId,
        callerId,
        outcome,
        seconds: talkSeconds,
      }),
      keepalive: true,
    }).catch(() => {});
  }, []);

  // Ends the call: write the history entry first, then reset everything.
  const finish = useCallback(
    (outcome: CallOutcome | null, message?: string) => {
      if (outcome) reportCall(outcome);
      if (message) setError(message);
      cleanup();
    },
    [reportCall, cleanup]
  );

  const getMedia = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Calling needs a secure (HTTPS) connection and a supported browser.");
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      localRef.current = stream;
      return stream;
    } catch {
      throw new Error(
        "Could not access your microphone. Please allow microphone permission and try again."
      );
    }
  }, []);

  const createPeer = useCallback(() => {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });

    localRef.current?.getTracks().forEach((track) => {
      pc.addTrack(track, localRef.current as MediaStream);
    });

    pc.onicecandidate = (event) => {
      if (event.candidate) callSend("ice", { candidate: event.candidate.toJSON() });
    };

    pc.ontrack = (event) => {
      setRemoteStream(event.streams[0] ?? null);
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") {
        if (timerRef.current) clearTimeout(timerRef.current);
        if (!connectedAtRef.current) connectedAtRef.current = Date.now();
        updateState("connected");
      } else if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        if (stateRef.current !== "idle") {
          finish(
            connectedAtRef.current ? "completed" : "missed",
            "The call was disconnected."
          );
        }
      }
    };

    pcRef.current = pc;
    return pc;
  }, [callSend, updateState, finish]);

  const flushPendingIce = useCallback(async () => {
    const pc = pcRef.current;
    if (!pc) return;
    const queued = pendingIceRef.current;
    pendingIceRef.current = [];
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(candidate);
      } catch (err) {
        console.warn("Could not add ICE candidate:", err);
      }
    }
  }, []);

  const startConnectTimer = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      if (stateRef.current === "connecting") {
        finish("missed", "Could not connect the call. Please try again.");
      }
    }, CONNECT_TIMEOUT_MS);
  }, [finish]);

  // Makes sure an old channel with the same name is gone before using it again.
  const freshChannel = useCallback(
    async (topic: string) => {
      const existing = supabase
        .getChannels()
        .find((channel) => channel.topic === `realtime:${topic}`);
      if (existing) await supabase.removeChannel(existing);

      return supabase.channel(topic, {
        config: { broadcast: { self: false } },
      });
    },
    [supabase]
  );

  // The caller found out that the callee declined.
  const handleDeclined = useCallback(
    (payload: Record<string, unknown>) => {
      const callId = String(payload.callId || "");

      if (
        !isCallerRef.current ||
        stateRef.current !== "calling" ||
        callIdRef.current !== callId
      ) {
        return;
      }

      const cid = convRef.current;

      // Stop the ringing everywhere else.
      ringSend("cancel", { callId });
      if (role === "customer" && cid) notifyCall("declined", cid);

      finish("declined", "Call declined.");
    },
    [role, ringSend, finish]
  );

  // The callee hears about a new call.
  const handleInvite = useCallback(
    (payload: Record<string, unknown>) => {
      const callId = String(payload.callId || "");
      const cid = String(payload.conversationId || "");
      if (!callId || !cid) return;

      // Ignore calls this person already declined, or that others handled.
      const ignoreUntil = ignoredCallsRef.current.get(callId);
      if (ignoreUntil && ignoreUntil > Date.now()) return;

      if (stateRef.current !== "idle") return;

      convRef.current = cid;
      callIdRef.current = callId;
      callerIdRef.current = String(payload.from || "");
      isCallerRef.current = false;
      connectedAtRef.current = null;

      setPeerName(
        role === "agent"
          ? String(payload.name || "Customer")
          : peerLabelRef.current
      );
      setError("");
      updateState("incoming");

      // Show a notification if this tab is in the background.
      if (document.visibilityState === "hidden") {
        void showLocalNotification(
          "Incoming call",
          `${
            role === "agent"
              ? String(payload.name || "Customer")
              : peerLabelRef.current
          } is calling you`,
          { tag: `gamebook-call-${cid}`, requireInteraction: true }
        );
      }

      timerRef.current = setTimeout(() => {
        if (stateRef.current === "incoming") {
          ignoredCallsRef.current.set(callId, Date.now() + IGNORE_CALL_MS);
          finish("missed");
        }
      }, RING_TIMEOUT_MS);
    },
    [role, updateState, finish]
  );

  // The caller gave up, or another agent already answered.
  const handleCancelOrTaken = useCallback(
    (payload: Record<string, unknown>) => {
      const callId = String(payload.callId || "");

      if (callId) {
        ignoredCallsRef.current.set(callId, Date.now() + IGNORE_CALL_MS);
      }
      if (stateRef.current === "incoming" && callIdRef.current === callId) {
        cleanup();
      }
    },
    [cleanup]
  );

  // Private channel used by the two people on this call.
  const openCallChannel = useCallback(
    async (cid: string) => {
      const channel = await freshChannel(`call-${cid}`);

      await new Promise<void>((resolve, reject) => {
        channel
          .on("broadcast", { event: "accept" }, async () => {
            // The caller's side: the callee answered, so start the audio.
            if (stateRef.current !== "calling") return;

            if (inviteTimerRef.current) clearInterval(inviteTimerRef.current);
            inviteTimerRef.current = null;

            updateState("connecting");
            startConnectTimer();
            try {
              const pc = createPeer();
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              callSend("offer", { sdp: offer });
            } catch (err) {
              console.error("Could not create call offer:", err);
              callSend("end");
              finish("missed", "Could not start the call.");
            }
          })
          .on("broadcast", { event: "offer" }, async ({ payload }) => {
            // The callee's side: receive the offer and answer it.
            if (stateRef.current !== "connecting") return;
            try {
              const pc = createPeer();
              await pc.setRemoteDescription(payload.sdp);
              await flushPendingIce();
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              callSend("answer", { sdp: answer });
            } catch (err) {
              console.error("Could not answer call:", err);
              callSend("end");
              finish("missed", "Could not connect the call.");
            }
          })
          .on("broadcast", { event: "answer" }, async ({ payload }) => {
            const pc = pcRef.current;
            if (!pc) return;
            try {
              await pc.setRemoteDescription(payload.sdp);
              await flushPendingIce();
            } catch (err) {
              console.error("Could not apply call answer:", err);
            }
          })
          .on("broadcast", { event: "ice" }, async ({ payload }) => {
            const pc = pcRef.current;
            if (pc?.remoteDescription) {
              try {
                await pc.addIceCandidate(payload.candidate);
              } catch (err) {
                console.warn("Could not add ICE candidate:", err);
              }
            } else {
              pendingIceRef.current.push(payload.candidate);
            }
          })
          .on("broadcast", { event: "end" }, () => {
            if (stateRef.current !== "idle") {
              finish(connectedAtRef.current ? "completed" : "missed");
            }
          })
          .subscribe((status) => {
            if (status === "SUBSCRIBED") resolve();
            if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
              reject(new Error("Could not connect the call. Please try again."));
            }
          });

        callChRef.current = channel;
      });
    },
    [freshChannel, updateState, startConnectTimer, createPeer, callSend, flushPendingIce, finish]
  );

  // Agent only: opens the customer's own channel so their phone can ring.
  const openDialChannel = useCallback(
    async (customerId: string) => {
      const channel = await freshChannel(personalChannelName(customerId));

      await new Promise<void>((resolve, reject) => {
        channel
          .on("broadcast", { event: "declined" }, ({ payload }) => {
            handleDeclined(payload);
          })
          .subscribe((status) => {
            if (status === "SUBSCRIBED") resolve();
            if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
              reject(new Error("Could not reach the customer. Please try again."));
            }
          });

        dialRef.current = channel;
      });
    },
    [freshChannel, handleDeclined]
  );

  // Unlock the browser's audio on the first click or key press, so the
  // ringtone is allowed to play later when a call arrives.
  useEffect(() => {
    const unlock = () => {
      const ctx = getAudioContext();
      if (ctx && ctx.state === "suspended") void ctx.resume().catch(() => {});
    };

    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);

    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  // Shared lobby: agents hear customer calls here, and a customer who is
  // calling hears here that an agent declined.
  useEffect(() => {
    if (!userId) return;

    let channel: RealtimeChannel | null = null;

    // Short delay so React's double-mount in development does not create the
    // same channel twice.
    const startTimer = setTimeout(() => {
      channel = supabase.channel(LOBBY, {
        config: { broadcast: { self: false } },
      });

      channel
        .on("broadcast", { event: "invite" }, ({ payload }) => {
          if (role === "agent") handleInvite(payload);
        })
        .on("broadcast", { event: "cancel" }, ({ payload }) => {
          if (role === "agent") handleCancelOrTaken(payload);
        })
        .on("broadcast", { event: "taken" }, ({ payload }) => {
          if (role === "agent") handleCancelOrTaken(payload);
        })
        .on("broadcast", { event: "declined" }, ({ payload }) => {
          if (role === "customer") handleDeclined(payload);
        })
        .subscribe((status) => {
          lobbyReadyRef.current = status === "SUBSCRIBED";
        });

      lobbyRef.current = channel;
    }, 200);

    return () => {
      clearTimeout(startTimer);
      lobbyReadyRef.current = false;
      lobbyRef.current = null;
      cleanup();
      if (channel) void supabase.removeChannel(channel);
    };
  }, [supabase, userId, role, cleanup, handleInvite, handleCancelOrTaken, handleDeclined]);

  // Customer only: listens on their own channel for calls from an agent.
  useEffect(() => {
    if (!userId || role !== "customer") return;

    let channel: RealtimeChannel | null = null;

    const startTimer = setTimeout(() => {
      channel = supabase.channel(personalChannelName(userId), {
        config: { broadcast: { self: false } },
      });

      channel
        .on("broadcast", { event: "invite" }, ({ payload }) => {
          handleInvite(payload);
        })
        .on("broadcast", { event: "cancel" }, ({ payload }) => {
          handleCancelOrTaken(payload);
        })
        .subscribe();

      personalRef.current = channel;
    }, 200);

    return () => {
      clearTimeout(startTimer);
      personalRef.current = null;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [supabase, userId, role, handleInvite, handleCancelOrTaken]);

  // Call duration timer.
  useEffect(() => {
    if (state !== "connected") return;
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [state]);

  // Auto-hide error messages.
  useEffect(() => {
    if (!error) return;
    const id = setTimeout(() => setError(""), 5000);
    return () => clearTimeout(id);
  }, [error]);

  // Start a call. A customer calls the support team (no argument needed).
  // An agent calls a customer and passes who to call.
  const startCall = useCallback(
    async (target?: CallTarget) => {
      if (!userId || stateRef.current !== "idle") return;

      let cid: string;
      let customerId = userId;
      let displayName: string;

      if (role === "customer") {
        const ownConversation = conversationIdRef.current;
        if (!ownConversation) return;

        if (!lobbyReadyRef.current) {
          setError("Calling is still connecting. Please try again in a moment.");
          return;
        }

        cid = ownConversation;
        displayName = peerLabelRef.current;
      } else {
        if (!target) return;

        cid = target.conversationId;
        customerId = target.customerId;
        displayName = target.customerName;
      }

      setError("");
      setPeerName(displayName);

      try {
        await getMedia();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not start the call.");
        return;
      }

      const callId = crypto.randomUUID();
      callIdRef.current = callId;
      convRef.current = cid;
      callerIdRef.current = userId;
      isCallerRef.current = true;
      connectedAtRef.current = null;
      updateState("calling");

      try {
        if (role === "agent") await openDialChannel(customerId);
        await openCallChannel(cid);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not start the call.");
        cleanup();
        return;
      }

      // The caller may have hung up while the channels were connecting.
      // (The state can change while waiting, so it is read again here.)
      if ((stateRef.current as CallState) !== "calling") return;
      const sendInvite = () =>
        ringSend("invite", {
          conversationId: cid,
          callId,
          name: myNameRef.current,
        });

      // Ring the page, and send a phone notification to whoever is away.
      sendInvite();
      notifyCall("start", cid);

      // Keep ringing, so someone who opens the page from the notification
      // a few seconds later still hears the call.
      inviteTimerRef.current = setInterval(() => {
        if ((stateRef.current as CallState) === "calling") sendInvite();
      }, INVITE_REPEAT_MS);

      // Nobody answered: give up after the ring time.
      timerRef.current = setTimeout(() => {
        ringSend("cancel", { callId });
        notifyCall("cancel", cid);
        finish("missed", "Call didn't connect. Please try again later.");
      }, RING_TIMEOUT_MS);
    },
    [userId, role, getMedia, updateState, openDialChannel, openCallChannel, ringSend, finish, cleanup]
  );

  // The person being called taps Accept.
  const acceptCall = useCallback(async () => {
    const cid = convRef.current;
    const callId = callIdRef.current;
    if ((stateRef.current as CallState) !== "incoming" || !cid || !callId) return;

    if (timerRef.current) clearTimeout(timerRef.current);
    closeCallNotifications(cid);

    try {
      await getMedia();
    } catch (err) {
      ignoredCallsRef.current.set(callId, Date.now() + IGNORE_CALL_MS);
      setError(err instanceof Error ? err.message : "Could not answer the call.");
      cleanup();
      return;
    }

    // The caller may have given up while the microphone was starting.
    if ((stateRef.current as CallState) !== "incoming") {
      localRef.current?.getTracks().forEach((track) => track.stop());
      localRef.current = null;
      return;
    }

    updateState("connecting");
    startConnectTimer();

    try {
      await openCallChannel(cid);
    } catch (err) {
      ignoredCallsRef.current.set(callId, Date.now() + IGNORE_CALL_MS);
      setError(err instanceof Error ? err.message : "Could not answer the call.");
      cleanup();
      return;
    }

    if ((stateRef.current as CallState) !== "connecting") return;

    // An agent answering a customer: tell the other agents to stop ringing.
    if (role === "agent") {
      sendOn(lobbyRef.current, "taken", { callId });
      notifyCall("answered", cid);
    }

    callSend("accept");
  }, [role, getMedia, updateState, startConnectTimer, openCallChannel, sendOn, callSend, cleanup]);

  // The person being called taps Decline: the caller's call ends right away.
  const declineCall = useCallback(() => {
    const callId = callIdRef.current;

    if (callId) {
      ignoredCallsRef.current.set(callId, Date.now() + IGNORE_CALL_MS);
      replySend("declined", { callId });
    }

    finish("declined");
  }, [replySend, finish]);

  // Either side taps the red end button.
  const hangUp = useCallback(() => {
    const cid = convRef.current;
    const callId = callIdRef.current;

    if (stateRef.current === "calling" && cid) {
      ringSend("cancel", { callId });
      notifyCall("cancel", cid);
      finish("missed");
    } else {
      callSend("end");
      finish(connectedAtRef.current ? "completed" : "missed");
    }
  }, [ringSend, callSend, finish]);

  const toggleMute = useCallback(() => {
    const tracks = localRef.current?.getAudioTracks() ?? [];
    const nextMuted = !tracks.every((t) => !t.enabled);
    tracks.forEach((t) => (t.enabled = !nextMuted));
    setMuted(nextMuted);
  }, []);

  return {
    state,
    muted,
    error,
    seconds,
    remoteStream,
    peerName,
    startCall,
    acceptCall,
    declineCall,
    hangUp,
    toggleMute,
  };
}

/* ------------------------------ CALL SCREEN ------------------------------ */

function formatDuration(total: number) {
  const m = Math.floor(total / 60).toString().padStart(2, "0");
  const s = (total % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

// Phone-style ring (double ring every 3 seconds). Vibrates on phones for
// incoming calls.
function useRingtone(active: boolean, vibrate: boolean) {
  useEffect(() => {
    if (!active) return;

    const ctx = getAudioContext();

    const burst = (offset: number) => {
      if (!ctx) return;
      [440, 480].forEach((frequency) => {
        const oscillator = ctx.createOscillator();
        const gain = ctx.createGain();
        oscillator.frequency.value = frequency;
        gain.gain.value = 0.06;
        oscillator.connect(gain);
        gain.connect(ctx.destination);
        const start = ctx.currentTime + offset;
        oscillator.start(start);
        oscillator.stop(start + 0.4);
      });
    };

    const ring = () => {
      if (ctx) {
        if (ctx.state === "suspended") void ctx.resume().catch(() => {});
        burst(0);
        burst(0.6);
      }
      if (vibrate && typeof navigator !== "undefined" && navigator.vibrate) {
        try {
          navigator.vibrate([400, 200, 400]);
        } catch {
          // Some browsers block vibration until the page has been tapped.
        }
      }
    };

    ring();
    const id = setInterval(ring, 3000);

    return () => {
      clearInterval(id);
      if (vibrate && typeof navigator !== "undefined" && navigator.vibrate) {
        try {
          navigator.vibrate(0);
        } catch {
          // ignore
        }
      }
    };
  }, [active, vibrate]);
}

type OverlayProps = {
  call: ReturnType<typeof useCall>;
  avatarUrl?: string;
};

export function CallOverlay({ call, avatarUrl }: OverlayProps) {
  const remoteAudioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = call.remoteStream;
  }, [call.remoteStream, call.state]);

  useRingtone(
    call.state === "incoming" || call.state === "calling",
    call.state === "incoming"
  );

  if (call.state === "idle") {
    return call.error ? (
      <div
        role="alert"
        className="fixed left-1/2 top-4 z-[10000] -translate-x-1/2 rounded-xl border border-red-400/30 bg-[#2a1618] px-4 py-3 text-sm text-red-200 shadow-xl"
      >
        {call.error}
      </div>
    ) : null;
  }

  const statusText =
    call.state === "incoming"
      ? "Incoming voice call…"
      : call.state === "calling"
        ? "Calling…"
        : call.state === "connecting"
          ? "Connecting…"
          : formatDuration(call.seconds);

  const round =
    "flex h-16 w-16 items-center justify-center rounded-full text-2xl transition active:scale-95";

  return (
    <div className="fixed inset-0 z-[10000] flex flex-col items-center justify-between bg-[#18191A] px-6 py-12 text-white">
      <audio ref={remoteAudioRef} autoPlay />

      <div className="mt-10 flex flex-col items-center text-center">
        <div className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-full border border-purple-400/30 bg-gradient-to-br from-purple-500 to-blue-500 text-4xl">
          {avatarUrl ? (
            <img src={avatarUrl} alt={call.peerName} className="h-full w-full object-cover" />
          ) : (
            call.peerName.slice(0, 1).toUpperCase() || "🎧"
          )}
        </div>
        <h2 className="mt-5 text-2xl font-bold">{call.peerName}</h2>
        <p className="mt-1 text-sm text-slate-300">{statusText}</p>
      </div>

      <div className="mb-6 flex items-center gap-6">
        {call.state === "incoming" ? (
          <>
            <button
              type="button"
              onClick={call.declineCall}
              className={`${round} bg-red-500 hover:bg-red-600`}
              aria-label="Decline call"
            >
              ✕
            </button>
            <button
              type="button"
              onClick={() => void call.acceptCall()}
              className={`${round} bg-green-500 hover:bg-green-600`}
              aria-label="Accept call"
            >
              📞
            </button>
          </>
        ) : (
          <>
            {call.state !== "calling" && (
              <button
                type="button"
                onClick={call.toggleMute}
                className={`${round} ${call.muted ? "bg-white text-black" : "bg-white/15 hover:bg-white/25"}`}
                aria-label={call.muted ? "Unmute" : "Mute"}
              >
                {call.muted ? "🔇" : "🎤"}
              </button>
            )}
            <button
              type="button"
              onClick={call.hangUp}
              className={`${round} bg-red-500 hover:bg-red-600`}
              aria-label="End call"
            >
              ✕
            </button>
          </>
        )}
      </div>
    </div>
  );
}