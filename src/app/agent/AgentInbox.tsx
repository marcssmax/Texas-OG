"use client";

import { useCall, CallOverlay } from "@/components/CallKit";
import { CallLogRow, parseCallLog, callLogPreview } from "@/components/CallLog";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import NotificationSetup from "@/components/NotificationSetup";
import PresenceTracker from "@/components/PresenceTracker";
import { isOnline, formatLastSeen } from "@/lib/presence/status";

type Conversation = {
  id: string;
  customer_id: string;
  agent_id: string | null;
  status: string;
  created_at: string;
  updated_at: string;
};
type MessageAttachment = {
  id: string;
  message_id: string;
  conversation_id: string;
  uploaded_by: string;
  file_path: string;
  file_name: string;
  mime_type: string;
  file_size: number;
  created_at: string;
  signedUrl?: string;
};
type Message = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
  delivered_at: string | null;
  reply_to_id: string | null;
  pending?: boolean;
  failed?: boolean;
};
function isEmojiOnlyMessage(value: string) {
  return /^[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F\u200D\u{1F1E6}-\u{1F1FF}\u20E3\s]+$/u.test(value.trim());
}

type Reaction = {
  id: string;
  message_id: string;
  user_id: string;
  emoji: string;
};

type CustomerSupportControl = {
  customer_id: string;
  is_blocked: boolean;
  is_muted: boolean;
};

type Customer = {
  id: string;
  username: string | null;
  display_name: string | null;
};

type CustomerNickname = {
  customer_id: string;
  nickname: string;
  updated_by: string;
  updated_at: string;
};

type Props = {
  isAdminView?: boolean;
  agentId: string;
  agentName: string;
  canReply?: boolean;
  showModerationControls?: boolean;
  canBlockCustomers?: boolean;
  canMuteCustomers?: boolean;
  canManageNotes?: boolean;
  canManageAnnouncements?: boolean;
  canManageSupportInfo?: boolean;
};

export default function AgentInbox({
  isAdminView = false,
  agentId,
  agentName,
  canReply = true,
  showModerationControls = false,
  canBlockCustomers = false,
  canMuteCustomers = false,
  canManageNotes = false,
  canManageAnnouncements = false,
  canManageSupportInfo = false,
}: Props) {
  const supabase = useMemo(() => createClient(), []);
  const call = useCall({ userId: agentId, role: "agent", myName: agentName });

  // Lock the browser page itself so only the chat message list scrolls.
  // Restored automatically when leaving this screen.
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prev = {
      htmlOverflow: html.style.overflow,
      bodyOverflow: body.style.overflow,
      htmlOverscroll: html.style.overscrollBehavior,
      bodyOverscroll: body.style.overscrollBehavior,
    };

    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";
    body.style.overscrollBehavior = "none";

    return () => {
      html.style.overflow = prev.htmlOverflow;
      body.style.overflow = prev.bodyOverflow;
      html.style.overscrollBehavior = prev.htmlOverscroll;
      body.style.overscrollBehavior = prev.bodyOverscroll;
    };
  }, []);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [customerPresence, setCustomerPresence] = useState<
    Record<string, { last_seen_at: string }>
  >({});
  const [nicknames, setNicknames] = useState<Record<string, string>>({});
  const [nicknameInput, setNicknameInput] = useState("");
  const [savingNickname, setSavingNickname] = useState(false);

  const [messages, setMessages] = useState<Message[]>([]);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);
  const previousMessageIdsRef = useRef<Set<string> | null>(null);
  const [newIncomingCount, setNewIncomingCount] = useState(0);
  const trackedConversationIdRef = useRef<string | null>(null);

  // FLOATING NOTIFICATION (toast) for new customer messages
  const [toast, setToast] = useState<{
    conversationId: string;
    title: string;
    text: string;
  } | null>(null);
  const seenMessageIdsRef = useRef<Set<string> | null>(null);

  // Swipe-to-dismiss for the floating notification.
  const toastTouchStart = useRef<{ x: number; y: number } | null>(null);
  const [toastOffset, setToastOffset] = useState({ x: 0, y: 0 });

  useEffect(() => {
    setToastOffset({ x: 0, y: 0 });
    toastTouchStart.current = null;
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const [attachments, setAttachments] = useState<MessageAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [selectedUploadFile, setSelectedUploadFile] = useState<File | null>(null);
  const [fullScreenImage, setFullScreenImage] = useState<string | null>(null);
  const fullScreenImageRef = useRef<string | null>(null);

  const closeFullScreenImage = () => {
    fullScreenImageRef.current = null;
    setFullScreenImage(null);
    if (window.history.state?.gamebookImageViewer) {
      window.history.back();
    }
  };

  const [fullScreenImageName, setFullScreenImageName] = useState("photo.jpg");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [reactionPopupMessageId, setReactionPopupMessageId] = useState<string | null>(null);
  const [reactionPickerMessageId, setReactionPickerMessageId] = useState<string | null>(null);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [customers, setCustomers] = useState<Record<string, Customer>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileDashboard, setMobileDashboard] = useState(true);
  const [mobileInbox, setMobileInbox] = useState(true);
  const [reply, setReply] = useState("");
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);

  const chatEmojis = [
    "😀", "😂", "🥰", "😍", "😊", "😉",
    "😭", "😎", "🤔", "😮", "😢", "🙏",
    "👍", "👎", "👏", "🙌", "❤️", "🔥",
    "🎉", "💯", "✨", "💪", "🤝", "😘",
  ];
  const [replyToMessage, setReplyToMessage] = useState<Message | null>(null);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const [search, setSearch] = useState("");
  const [messageSearch, setMessageSearch] = useState("");
  const [showMessageSearch, setShowMessageSearch] = useState(false);
  const [showCustomerProfile, setShowCustomerProfile] = useState(false);
  const [deletingConversation, setDeletingConversation] = useState(false);
  const [deleteConversationError, setDeleteConversationError] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [lunaProfilePicture, setLunaProfilePicture] = useState("");
  const [lunaDisplayName, setLunaDisplayName] = useState("Texas-OG");

  useEffect(() => {
    let active = true;

    async function loadLunaProfile() {
      const { data, error } = await supabase
        .from("portal_settings")
        .select("display_name, profile_picture_url")
        .eq("id", 1)
        .maybeSingle();

      if (!active) return;

      if (error) {
        console.error("Unable to load Texas-OG profile:", error);
        return;
      }

      setLunaDisplayName(data?.display_name || "Texas-OG");
      setLunaProfilePicture(data?.profile_picture_url || "");
    }

    void loadLunaProfile();

    return () => {
      active = false;
    };
  }, [supabase]);

  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [supportControl, setSupportControl] =
    useState<CustomerSupportControl | null>(null);
  const [moderationLoading, setModerationLoading] = useState(false);

  // Close the full-screen image before browser Back leaves the chat.
  useEffect(() => {
    const handleImageBack = (event: PopStateEvent) => {
      if (!fullScreenImageRef.current) return;

      event.stopImmediatePropagation();
      fullScreenImageRef.current = null;
      setFullScreenImage(null);
    };

    window.addEventListener("popstate", handleImageBack, true);
    return () => window.removeEventListener("popstate", handleImageBack, true);
  }, []);

  const loadInbox = useCallback(async () => {
    const { data, error: conversationError } = await supabase
      .from("conversations")
      .select("id, customer_id, agent_id, status, created_at, updated_at")
      .order("updated_at", { ascending: false });

    if (conversationError) {
      setError("Unable to load conversations: " + conversationError.message);
      setLoading(false);
      return;
    }

    const rows = (data || []) as Conversation[];
    setConversations(rows);

    const { data: nicknameData, error: nicknameError } = await supabase
      .from("customer_internal_nicknames")
      .select("customer_id, nickname");

    if (nicknameError) {
      console.error("Unable to load customer nicknames:", nicknameError.message);
    } else {
      const nicknameMap: Record<string, string> = {};

      for (const item of nicknameData ?? []) {
        nicknameMap[item.customer_id] = item.nickname;
      }

      setNicknames(nicknameMap);
    }

    const customerIds = [...new Set(rows.map((item) => item.customer_id))];

    if (customerIds.length > 0) {
      const { data: customerData, error: customerError } = await supabase
        .from("profiles")
        .select("id, username, display_name")
        .in("id", customerIds);

      if (customerError) {
        setError("Unable to load customers: " + customerError.message);
      } else {
        const map: Record<string, Customer> = {};

        for (const customer of (customerData || []) as Customer[]) {
          map[customer.id] = customer;
        }

        setCustomers(map);
      }
    }

    if (customerIds.length > 0) {
      const { data: presenceData, error: presenceError } = await supabase
        .from("user_presence")
        .select("user_id, last_seen_at")
        .in("user_id", customerIds);

      if (presenceError) {
        console.error("Unable to load customer presence:", presenceError.message);
      } else {
        const presenceMap: Record<string, { last_seen_at: string }> = {};

        for (const item of presenceData ?? []) {
          presenceMap[item.user_id] = {
            last_seen_at: item.last_seen_at,
          };
        }

        setCustomerPresence(presenceMap);
      }
    }

    if (rows.length === 0) {
      setMessages([]);
      setReactions([]);
      setLoading(false);
      return;
    }

    const { data: messageData, error: messageError } = await supabase
      .from("messages")
      .select("id, conversation_id, sender_id, body, created_at, read_at, delivered_at, reply_to_id")
      .in("conversation_id", rows.map((item) => item.id))
      .order("created_at", { ascending: true });

    if (messageError) {
      setError("Unable to load messages: " + messageError.message);
    } else {
      const loadedMessages = (messageData || []) as Message[];
      const undeliveredCustomerMessages = loadedMessages.filter((message) => {
        const conversation = rows.find((item) => item.id === message.conversation_id);
        return conversation &&
          message.sender_id === conversation.customer_id &&
          !message.delivered_at;
      });

      if (undeliveredCustomerMessages.length > 0) {
        const deliveredAt = new Date().toISOString();
        const { data: updatedMessages, error: deliveryError } = await supabase
          .from("messages")
          .update({ delivered_at: deliveredAt })
          .in("id", undeliveredCustomerMessages.map((message) => message.id))
          .is("delivered_at", null)
          .select("id");

        if (deliveryError) {
          setError("Unable to record message delivery: " + deliveryError.message);
        } else if (!updatedMessages || updatedMessages.length === 0) {
          console.warn("Delivery update returned zero rows. Check Supabase RLS and message ownership.");
        } else {
          const deliveredIds = new Set(updatedMessages.map((item) => item.id));
          for (const message of loadedMessages) {
            if (deliveredIds.has(message.id)) message.delivered_at = deliveredAt;
          }
        }
      }

      setMessages((previous) => {
        const pendingMessages = previous.filter(
          (item) =>
            item.pending &&
            !loadedMessages.some((serverItem) => serverItem.id === item.id)
        );

        return [...loadedMessages, ...pendingMessages];
      });

      const messageIds = loadedMessages.map((message) => message.id);

      if (messageIds.length > 0) {
        const { data: attachmentData, error: attachmentError } = await supabase
          .from("message_attachments")
          .select("*")
          .in("message_id", messageIds);

        if (attachmentError) {
          console.error("Attachment loading error:", attachmentError);
        } else {
          const attachmentsWithUrls = await Promise.all(
            (attachmentData || []).map(async (attachment) => {
              const { data } = await supabase.storage
                .from("chat-attachments")
                .createSignedUrl(attachment.file_path, 3600);

              return {
                ...attachment,
                signedUrl: data?.signedUrl,
              };
            })
          );

          setAttachments(attachmentsWithUrls);
        }

        const { data: reactionData, error: reactionError } = await supabase
          .from("message_reactions")
          .select("id, message_id, user_id, emoji")
          .in("message_id", messageIds);

        if (reactionError) {
          setError("Unable to load reactions: " + reactionError.message);
        } else {
          setReactions((reactionData || []) as Reaction[]);
        }
      } else {
        setReactions([]);
      }
    }

    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    let active = true;

    // If loading ever fails, show a message instead of spinning forever.
    loadInbox().catch((err) => {
      console.error("Inbox load failed:", err);
      if (active) {
        setError("Could not load the inbox. Please refresh the page.");
        setLoading(false);
      }
    });

    const refreshInterval = setInterval(() => {
      if (active) void loadInbox().catch(() => {});
    }, 3000);

    const channel = supabase
      .channel("gamebook-agent-inbox")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "messages" },
        () => {
          if (active) void loadInbox().catch(() => {});
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "conversations" },
        () => {
          if (active) void loadInbox().catch(() => {});
        }
      )
      .subscribe();

    return () => {
      active = false;
      clearInterval(refreshInterval);
      supabase.removeChannel(channel);
    };
  }, [supabase, loadInbox]);

  // Open the conversation requested by a phone notification.
  useEffect(() => {
    if (loading) return;

    const requestedId = new URLSearchParams(window.location.search)
      .get("conversation");

    if (!requestedId) return;

    const requestedConversation = conversations.find(
      (item) => item.id === requestedId
    );

    if (requestedConversation) {
      setSelectedId(requestedConversation.id);
      setMobileDashboard(false);
      setMobileInbox(false);
      window.history.replaceState({}, "", "/agent");
    }
  }, [loading, conversations]);

  const markConversationRead = useCallback(async (conversationId: string) => {
    const conversation = conversations.find((item) => item.id === conversationId);
    if (!conversation) return;

    const readAt = new Date().toISOString();
    const { error: readError } = await supabase
      .from("messages")
      .update({ read_at: readAt })
      .eq("conversation_id", conversationId)
      .eq("sender_id", conversation.customer_id)
      .is("read_at", null);

    if (readError) {
      setError("Unable to mark messages as read: " + readError.message);
      return;
    }

    setMessages((current) =>
      current.map((message) =>
        message.conversation_id === conversationId &&
        message.sender_id === conversation.customer_id &&
        message.read_at === null
          ? { ...message, read_at: readAt }
          : message
      )
    );
  }, [supabase, conversations]);

  useEffect(() => {
    if (!selectedId) return;
    const conversation = conversations.find((item) => item.id === selectedId);
    if (!conversation) return;

    const hasUnreadCustomerMessages = messages.some(
      (message) =>
        message.conversation_id === selectedId &&
        message.sender_id === conversation.customer_id &&
        message.read_at === null
    );

    if (hasUnreadCustomerMessages) void markConversationRead(selectedId);
  }, [selectedId, conversations, messages, markConversationRead]);

  async function saveCustomerNickname() {
    if (!selectedConversation || !nicknameInput.trim()) return;

    setSavingNickname(true);

    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      setError("Unable to identify your account.");
      setSavingNickname(false);
      return;
    }

    const nickname = nicknameInput.trim();

    const { error } = await supabase
      .from("customer_internal_nicknames")
      .upsert(
        {
          customer_id: selectedConversation.customer_id,
          nickname,
          updated_by: user.id,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "customer_id" }
      );

    if (error) {
      setError("Unable to save nickname: " + error.message);
    } else {
      setNicknames((previous) => ({
        ...previous,
        [selectedConversation.customer_id]: nickname,
      }));
      setError("");
    }

    setSavingNickname(false);
  }

  async function clearCustomerNickname() {
    if (!selectedConversation) return;

    setSavingNickname(true);

    const customerId = selectedConversation.customer_id;

    const { error } = await supabase
      .from("customer_internal_nicknames")
      .delete()
      .eq("customer_id", customerId);

    if (error) {
      setError("Unable to clear nickname: " + error.message);
    } else {
      setNicknames((previous) => {
        const updated = { ...previous };
        delete updated[customerId];
        return updated;
      });

      setNicknameInput("");
      setError("");
    }

    setSavingNickname(false);
  }

  function getCustomerLabel(customerId: string) {
    const customer = customers[customerId];

    const originalLabel =
      customer?.display_name?.trim() ||
      customer?.username?.trim() ||
      `Customer · ${customerId.slice(0, 8)}`;

    const nickname = nicknames[customerId]?.trim();

    return nickname
      ? `${nickname} (${originalLabel})`
      : originalLabel;
  }

  const conversationActivity = useMemo(() => {
    const activity: Record<string, { latest: number; unread: number }> = {};

    for (const conversation of conversations) {
      activity[conversation.id] = {
        latest: new Date(conversation.updated_at || conversation.created_at).getTime(),
        unread: 0,
      };
    }

    for (const message of messages) {
      const item = activity[message.conversation_id];
      if (!item) continue;

      const messageTime = new Date(message.created_at).getTime();
      if (Number.isFinite(messageTime)) item.latest = Math.max(item.latest, messageTime);

      const conversation = conversations.find((row) => row.id === message.conversation_id);
      if (
        conversation &&
        message.sender_id === conversation.customer_id &&
        message.read_at === null
      ) {
        item.unread += 1;
      }
    }

    return activity;
  }, [conversations, messages]);

  const visibleConversations = [...conversations]
    .filter((conversation) =>
      getCustomerLabel(conversation.customer_id)
        .toLowerCase()
        .includes(search.trim().toLowerCase())
    )
    .sort((a, b) =>
      (conversationActivity[b.id]?.latest ?? 0) -
      (conversationActivity[a.id]?.latest ?? 0)
    );

  const selectedMessages = messages.filter(
    (item) => item.conversation_id === selectedId
  );

  const filteredSelectedMessages = selectedMessages.filter((item) =>
    item.body.toLowerCase().includes(messageSearch.trim().toLowerCase())
  );

  const reactionEmojis = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

  async function toggleReaction(messageId: string, emoji: string) {
    const existing = reactions.find(
      (reaction) =>
        reaction.message_id === messageId &&
        reaction.user_id === agentId
    );

    if (existing?.emoji === emoji) {
      const { error } = await supabase
        .from("message_reactions")
        .delete()
        .eq("id", existing.id);

      if (error) {
        setError("Could not remove reaction: " + error.message);
        return;
      }

      setReactions((current) =>
        current.filter((reaction) => reaction.id !== existing.id)
      );
      return;
    }

    if (existing) {
      const { data, error } = await supabase
        .from("message_reactions")
        .update({ emoji })
        .eq("id", existing.id)
        .select("id, message_id, user_id, emoji")
        .single();

      if (error) {
        setError("Could not change reaction: " + error.message);
        return;
      }

      setReactions((current) =>
        current.map((reaction) =>
          reaction.id === existing.id ? data as Reaction : reaction
        )
      );
      return;
    }

    const { data, error } = await supabase
      .from("message_reactions")
      .insert({
        message_id: messageId,
        user_id: agentId,
        emoji,
      })
      .select("id, message_id, user_id, emoji")
      .single();

    if (error) {
      setError("Could not add reaction: " + error.message);
      return;
    }

    setReactions((current) => [...current, data as Reaction]);
  }

  async function sendReply(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!canReply) return;

    const selectedFile = selectedUploadFile;
    const conversationId = selectedId;

    const body =
      reply.trim() ||
      (selectedFile
        ? selectedFile.type.startsWith("image/")
          ? "📷 Photo"
          : "🎥 Video"
        : "");

    if ((!body && !selectedFile) || !conversationId || sending || uploading) return;

    setSending(true);
    setError("");

    // Text messages appear immediately while Supabase saves them.
    const optimisticId = `pending-${crypto.randomUUID()}`;
    const isTextMessage = !selectedFile;

    if (isTextMessage) {
      const optimisticMessage: Message = {
        id: optimisticId,
        conversation_id: conversationId,
        sender_id: (await supabase.auth.getUser()).data.user?.id ?? agentId,
        body,
        created_at: new Date().toISOString(),
        read_at: null,
        delivered_at: null,
        reply_to_id: replyToMessage?.id ?? null,
        pending: true,
      };

      setMessages((current) => [...current, optimisticMessage]);
      setReply("");
      setReplyToMessage(null);
    }

    try {
      const { data: sentMessage, error: sendError } = await supabase
        .from("messages")
        .insert({
          conversation_id: conversationId,
          sender_id: agentId,
          body,
          reply_to_id: replyToMessage?.id ?? null,
        })
        .select(
          "id, conversation_id, sender_id, body, created_at, read_at, delivered_at, reply_to_id"
        )
        .single();

      if (sendError) {
        if (isTextMessage) {
          setMessages((current) =>
            current.map((item) =>
              item.id === optimisticId
                ? { ...item, pending: false, failed: true }
                : item
            )
          );
        }

        setError("Message could not be sent: " + sendError.message);
        return;
      }

      // Replace the temporary message with the confirmed database message.
      if (isTextMessage) {
        const confirmedMessage = sentMessage as Message;

        setMessages((current) => {
          const withoutOptimistic = current.filter(
            (item) => item.id !== optimisticId
          );

          if (withoutOptimistic.some((item) => item.id === confirmedMessage.id)) {
            return withoutOptimistic;
          }

          return [...withoutOptimistic, confirmedMessage];
        });
      }

      // Keep the existing attachment upload process.
      if (selectedFile && sentMessage?.id) {
        setUploading(true);

        try {
          const safeFileName = selectedFile.name.replace(
            /[^a-zA-Z0-9._-]/g,
            "_"
          );

          const filePath = `${conversationId}/${sentMessage.id}/${Date.now()}-${safeFileName}`;

          const { error: uploadError } = await supabase.storage
            .from("chat-attachments")
            .upload(filePath, selectedFile, {
              contentType: selectedFile.type,
              upsert: false,
            });

          if (uploadError) throw uploadError;

          const { error: attachmentError } = await supabase
            .from("message_attachments")
            .insert({
              message_id: sentMessage.id,
              conversation_id: conversationId,
              uploaded_by: agentId,
              file_path: filePath,
              file_name: selectedFile.name,
              mime_type: selectedFile.type,
              file_size: selectedFile.size,
            });

          if (attachmentError) throw attachmentError;

          setSelectedUploadFile(null);
          if (fileInputRef.current) fileInputRef.current.value = "";
        } catch (uploadError) {
          setError(
            uploadError instanceof Error
              ? uploadError.message
              : "Could not upload attachment."
          );
        } finally {
          setUploading(false);
        }
      }

      if (!isTextMessage) {
        setReply("");
        setReplyToMessage(null);
      }

      // Notifications and inbox refresh must not delay message sending.
      void fetch("/api/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId,
          messageId: sentMessage.id,
        }),
      }).catch((notificationError) => {
        console.warn(
          "Could not send customer push notification:",
          notificationError
        );
      });

      void loadInbox().catch(() => {});
    } catch (error) {
      if (isTextMessage) {
        setMessages((current) =>
          current.map((item) =>
            item.id === optimisticId
              ? { ...item, pending: false, failed: true }
              : item
          )
        );
      }

      setError(
        error instanceof Error ? error.message : "Message could not be sent."
      );
    } finally {
      setSending(false);
    }
  }

  function formatTime(value: string) {
    return new Date(value).toLocaleString();
  }

  const selectedConversation = conversations.find(
    (item) => item.id === selectedId
  );

  useEffect(() => {
    if (!selectedId || !selectedConversation) {
      trackedConversationIdRef.current = null;
      previousMessageIdsRef.current = null;
      setNewIncomingCount(0);
      return;
    }

    const selectedMessagesNow = messages.filter(
      (item) => item.conversation_id === selectedId
    );

    if (trackedConversationIdRef.current !== selectedId) {
      trackedConversationIdRef.current = selectedId;
      previousMessageIdsRef.current = new Set(
        selectedMessagesNow.map((item) => item.id)
      );
      isNearBottomRef.current = true;
      setNewIncomingCount(0);
      return;
    }

    if (!previousMessageIdsRef.current) {
      previousMessageIdsRef.current = new Set(
        selectedMessagesNow.map((item) => item.id)
      );
      return;
    }

    const previousIds = previousMessageIdsRef.current;
    const newMessages = selectedMessagesNow.filter(
      (item) => !previousIds.has(item.id)
    );

    previousMessageIdsRef.current = new Set(
      selectedMessagesNow.map((item) => item.id)
    );

    if (newMessages.length === 0) return;

    // When I send a message myself, always jump to the bottom (like WhatsApp).
    const sentByMe = newMessages.some((item) => item.sender_id === agentId);

    if (isNearBottomRef.current || sentByMe) {
      requestAnimationFrame(() => {
        const container = messagesContainerRef.current;
        if (container) {
          container.scrollTo({
            top: container.scrollHeight,
            behavior: "smooth",
          });
        }
      });
    } else {
      const incomingCount = newMessages.filter(
        (item) =>
          item.sender_id === selectedConversation.customer_id &&
          !item.pending
      ).length;

      if (incomingCount > 0) {
        setNewIncomingCount((count) => count + incomingCount);
      }
    }
  }, [messages, selectedId, selectedConversation?.customer_id, agentId]);

  // FLOATING NOTIFICATION: watches ALL conversations, not just the open one.
  useEffect(() => {
    if (loading) return;

    // First run after loading: remember existing messages, don't notify.
    if (!seenMessageIdsRef.current) {
      seenMessageIdsRef.current = new Set(messages.map((m) => m.id));
      return;
    }

    const seen = seenMessageIdsRef.current;
    const fresh = messages.filter((m) => !seen.has(m.id));
    if (fresh.length === 0) return;
    fresh.forEach((m) => seen.add(m.id));

    const incoming = fresh.filter((m) => {
      if (m.pending) return false;
      const conv = conversations.find((c) => c.id === m.conversation_id);
      return !!conv && m.sender_id === conv.customer_id;
    });
    if (incoming.length === 0) return;

    const last = incoming[incoming.length - 1];
    const conv = conversations.find((c) => c.id === last.conversation_id);
    if (!conv) return;

    const title = getCustomerLabel(conv.customer_id);
    const text = parseCallLog(last.body)
      ? "📞 Call update"
      : last.body.length > 80
        ? last.body.slice(0, 80) + "…"
        : last.body;

    setToast({ conversationId: last.conversation_id, title, text });

    if (
      document.visibilityState === "hidden" &&
      typeof Notification !== "undefined" &&
      Notification.permission === "granted"
    ) {
      new Notification(title, { body: text });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, conversations, loading]);

  useEffect(() => {
    if (!selectedConversation) {
      setNicknameInput("");
      return;
    }

    setNicknameInput(
      nicknames[selectedConversation.customer_id] || ""
    );
  }, [selectedConversation?.customer_id]);

  useEffect(() => {
    if (
      (!showModerationControls && !canBlockCustomers && !canMuteCustomers) ||
      !selectedConversation
    ) {
      setSupportControl(null);
      return;
    }

    let active = true;

    async function loadSupportControl() {
      setModerationLoading(true);

      const { data, error: controlError } = await supabase
        .from("customer_support_controls")
        .select("customer_id, is_blocked, is_muted")
        .eq("customer_id", selectedConversation!.customer_id)
        .maybeSingle();

      if (!active) return;

      if (controlError) {
        setError("Unable to load customer controls: " + controlError.message);
      }

      setSupportControl(
        data
          ? data as CustomerSupportControl
          : {
              customer_id: selectedConversation!.customer_id,
              is_blocked: false,
              is_muted: false,
            }
      );

      setModerationLoading(false);
    }

    void loadSupportControl();

    return () => {
      active = false;
    };
  }, [showModerationControls, canBlockCustomers, canMuteCustomers, selectedConversation?.customer_id, supabase]);

  async function updateCustomerControl(
    field: "is_blocked" | "is_muted",
    value: boolean
  ) {
    const permitted =
      showModerationControls ||
      (field === "is_blocked" && canBlockCustomers) ||
      (field === "is_muted" && canMuteCustomers);

    if (!permitted || !selectedConversation || moderationLoading) {
      return;
    }

    if (
      field === "is_blocked" &&
      value &&
      !window.confirm(
        "Block this customer from sending support messages? They will still be able to log in and view support."
      )
    ) {
      return;
    }

    setModerationLoading(true);
    setError("");

    const nextControl = {
      customer_id: selectedConversation.customer_id,
      is_blocked: field === "is_blocked"
        ? value
        : supportControl?.is_blocked ?? false,
      is_muted: field === "is_muted"
        ? value
        : supportControl?.is_muted ?? false,
      updated_by: agentId,
      updated_at: new Date().toISOString(),
    };

    const { error: updateError } = await supabase
      .from("customer_support_controls")
      .upsert(nextControl, { onConflict: "customer_id" });

    if (updateError) {
      setError("Unable to update customer controls: " + updateError.message);
    } else {
      setSupportControl({
        customer_id: nextControl.customer_id,
        is_blocked: nextControl.is_blocked,
        is_muted: nextControl.is_muted,
      });
    }

    setModerationLoading(false);
  }

  async function permanentlyDeleteConversation() {
    if (!showModerationControls || !selectedConversation || deletingConversation) {
      return;
    }

    const conversationId = selectedConversation.id;

    setShowDeleteConfirm(false);

    setDeletingConversation(true);
    setDeleteConversationError("");

    try {
      const response = await fetch(
        "/api/admin/conversations/permanent-delete",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ conversationId }),
        }
      );

      const result = await response.json();

      if (!response.ok || result.success !== true || result.deleted !== true) {
        throw new Error(
          result.error || "Could not permanently delete conversation."
        );
      }

      // Remove the deleted conversation from the local UI.
      setConversations((previous) =>
        previous.filter((item) => item.id !== conversationId)
      );

      setMessages((previous) =>
        previous.filter((item) => item.conversation_id !== conversationId)
      );

      setAttachments((previous) =>
        previous.filter((item) => item.conversation_id !== conversationId)
      );

      const deletedMessageIds = messages
        .filter((item) => item.conversation_id === conversationId)
        .map((item) => item.id);

      setReactions((previous) =>
        previous.filter(
          (item) => !deletedMessageIds.includes(item.message_id)
        )
      );

      setSelectedId(null);
      setShowCustomerProfile(false);
      setMobileInbox(true);
      setReply("");
      setReplyToMessage(null);
      setDeleteConversationError("");

      if (result.cleanupPending) {
        window.alert(
          "Conversation permanently deleted. Some attachment files are still queued for automatic cleanup."
        );
      } else {
        window.alert("Conversation permanently deleted.");
      }
    } catch (error) {
      setDeleteConversationError(
        error instanceof Error
          ? error.message
          : "Unexpected deletion error."
      );
    } finally {
      setDeletingConversation(false);
    }
  }

  async function changeAgentDisplayName() {
    const newName = window.prompt("Enter your customer-facing display name:", agentName);

    if (newName === null) return;

    const trimmedName = newName.trim();

    if (!trimmedName) {
      window.alert("Display name cannot be empty.");
      return;
    }

    if (trimmedName.length > 40) {
      window.alert("Display name must be 40 characters or fewer.");
      return;
    }

    const { error } = await supabase
      .from("profiles")
      .update({ display_name: trimmedName })
      .eq("id", agentId);

    if (error) {
      window.alert("Could not update your name: " + error.message);
      return;
    }

    window.location.reload();
  }

  return (
    <main className="fixed inset-0 flex flex-col overflow-hidden bg-[#18191A] text-white">
      <PresenceTracker userId={agentId} />
      <header className={`${selectedId && !mobileInbox && !mobileDashboard ? "hidden md:flex" : "flex"} shrink-0 flex-wrap items-center justify-between gap-4 border-b border-white/10 bg-[#242526] px-5 py-5 md:px-8`}>
        <div>
          <h1 className="text-2xl font-bold text-yellow-400">TEXAS OG</h1>
          <p className="mt-1 text-xs text-purple-300">
            {isAdminView
              ? "Texas ADMINISTRATION"
              : "TEXAS OG SUPPORT WORKSPACE"}
          </p>
        </div>

        <div className="flex items-center gap-4">
          <NotificationSetup />
          <div className="text-right">

          </div>

          <form action="/api/auth/logout?next=/agent/login" method="POST">
            <button
              type="submit"
              className="rounded-lg border border-red-500/30 px-4 py-2 text-sm text-red-300 hover:bg-red-500/10"
            >
              Sign Out
            </button>
          </form>
        </div>
      </header>
      {mobileDashboard && (
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-5 md:hidden">
          <div className="rounded-2xl border border-white/10 bg-[#242526] p-5">
            <p className="text-xs font-bold tracking-widest text-purple-300">
              {isAdminView ? "ADMIN DASHBOARD" : "AGENT DASHBOARD"}
            </p>

            <h2 className="mt-3 text-2xl font-bold">{agentName}</h2>
            <button
              type="button"
              onClick={changeAgentDisplayName}
              className="mt-2 text-sm text-yellow-400 hover:text-yellow-300"
            >
              Edit my name
            </button>
            <p className="mt-1 text-sm text-green-400">
              Support Team · Logged in
            </p>
          </div>

          <div>
            <p className="mb-3 text-xs font-bold tracking-widest text-gray-400">
              {isAdminView ? "ADMINISTRATION MENU" : "MENU"}
            </p>

            <button
              onClick={() => {
                setMobileDashboard(false);
                setMobileInbox(true);
              }}
              className="flex w-full items-center gap-3 rounded-xl border border-purple-400/30 bg-purple-500/15 p-4 text-left font-semibold"
            >
              <span className="text-xl">💬</span>
              {isAdminView ? "Customer Conversations" : "Chats"}
              <span className="ml-auto text-purple-300">→</span>
            </button>

            <a
              href="/admin/message-management"
              className="mt-3 flex w-full items-center gap-3 rounded-xl border border-yellow-400/30 bg-yellow-400/10 p-4"
            >
              <span className="text-xl">💬</span>
              Message Management
              <span className="ml-auto text-yellow-300">→</span>
            </a>

            {isAdminView && (
              <div className="mt-3 space-y-3">
                <a
                  href="/admin"
                  className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-[#242526] p-4"
                >
                  <span className="text-xl">📊</span>
                  Admin Dashboard
                  <span className="ml-auto text-purple-300">→</span>
                </a>

                <a
                  href="/admin/luna-wheel-profile"
                  className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-[#242526] p-4"
                >
                  <span className="text-xl">🎡</span>
                  Texas OG Profile
                  <span className="ml-auto text-purple-300">→</span>
                </a>

                <a
                  href="/content-management"
                  className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-[#242526] p-4"
                >
                  <span className="text-xl">📝</span>
                  Notes & Announcements
                  <span className="ml-auto text-purple-300">→</span>
                </a>
              </div>
            )}
          </div>

          {(isAdminView || canManageNotes || canManageAnnouncements || canManageSupportInfo) && (
            <div>
              <p className="mb-3 text-xs font-bold tracking-widest text-gray-400">
                CONTENT MANAGEMENT
              </p>

              <div className="space-y-3">
                {(isAdminView || canManageNotes) && (
                  <a
                    href="/content-management"
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-[#242526] p-4"
                  >
                    <span>📝 Short Notes</span>
                    <span className="text-purple-300">Edit →</span>
                  </a>
                )}

                {(isAdminView || canManageAnnouncements) && (
                  <a
                    href="/content-management"
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-[#242526] p-4"
                  >
                    <span>📢 Announcements</span>
                    <span className="text-purple-300">Edit →</span>
                  </a>
                )}

                {(isAdminView || canManageSupportInfo) && (
                  <a
                    href="/content-management"
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-[#242526] p-4"
                  >
                    <span>ℹ️ Support Information</span>
                    <span className="text-purple-300">Edit →</span>
                  </a>
                )}
              </div>
            </div>
          )}

          <div className="rounded-xl border border-white/10 bg-[#242526] p-4">
            <p className="font-semibold">TEXAS OG Support</p>
            <p className="mt-2 text-xs leading-5 text-gray-400">
              Manage customer support content according to your assigned permissions.
            </p>
          </div>
        </div>
      )}
      <div className={`${mobileDashboard ? "hidden md:grid" : "grid"} min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)] overflow-hidden md:grid-cols-[340px_minmax(0,1fr)] md:grid-rows-1`}>
        <aside className={`${!mobileDashboard && mobileInbox ? "flex" : "hidden"} min-h-0 flex-col overflow-hidden border-r border-white/10 bg-[#242526] md:flex`}>
          <div className="border-b border-white/10 p-5">
            <button
              type="button"
              onClick={() => {
                setMobileDashboard(true);
                setMobileInbox(true);
              }}
              className="mb-4 flex items-center gap-2 rounded-xl border border-purple-400/30 bg-purple-500/15 px-3 py-2 text-xs font-semibold text-purple-200 md:hidden"
            >
              ← Dashboard
            </button>
            <h2 className="text-xl font-bold">Shared Inbox</h2>
            <p className="mt-1 text-sm text-gray-400">
              All customer conversations
            </p>

            <div className="mt-4 flex justify-between text-sm">
              <span className="text-gray-400">Conversations</span>
              <span className="rounded-full bg-purple-500/20 px-3 py-1 text-purple-300">
                {conversations.length}
              </span>
            </div>

            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search customers..."
              className="mt-4 w-full rounded-full border border-white/10 bg-[#303030] px-4 py-3 text-sm outline-none focus:border-[#0084FF]"
            />
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {loading && (
              <p className="p-5 text-sm text-gray-400">
                Loading conversations...
              </p>
            )}

            {!loading && visibleConversations.length === 0 && (
              <p className="p-5 text-sm text-gray-400">
                No customer conversations found.
              </p>
            )}

            {visibleConversations.map((conversation) => {
              const name = getCustomerLabel(conversation.customer_id);

              const lastMessage = messages
                .filter((item) => item.conversation_id === conversation.id)
                .at(-1);

              return (
                <button
                  key={conversation.id}
                  onClick={() => {
                    setSelectedId(conversation.id);
                    setMobileInbox(false);
                  }}
                  className={`w-full border-b border-white/5 p-5 text-left transition ${
                    (conversationActivity[conversation.id]?.unread ?? 0) > 0
                      ? "bg-blue-500/10 hover:bg-blue-500/15"
                      : selectedId === conversation.id
                        ? "bg-white/[0.06]"
                        : "bg-[#242526] hover:bg-white/[0.04]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-semibold">{name}</span>
                      {(() => {
                        const presence = customerPresence[conversation.customer_id];
                        const online = isOnline(presence);

                        return (
                          <p className={`mt-1 flex items-center gap-1 text-[11px] ${online ? "text-green-400" : "text-gray-400"}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${online ? "bg-green-400" : "bg-gray-500"}`} />
                            {online ? "Online" : presence ? formatLastSeen(presence.last_seen_at) : "Offline"}
                          </p>
                        );
                      })()}
                    </div>
                    <span className="flex items-center gap-2">
                      {(conversationActivity[conversation.id]?.unread ?? 0) > 0 && (
                        <span className="rounded-full bg-blue-500 px-2 py-0.5 text-[10px] font-bold text-white">
                          {conversationActivity[conversation.id].unread} NEW
                        </span>
                      )}
                      <span className="text-[10px] uppercase text-green-400">
                        {conversation.status}
                      </span>
                    </span>
                  </div>

                  <p className={`mt-1 truncate text-xs ${
                    (conversationActivity[conversation.id]?.unread ?? 0) > 0
                      ? "font-semibold text-blue-200"
                      : "text-gray-400"
                  }`}>
                    {lastMessage
                      ? parseCallLog(lastMessage.body)
                        ? callLogPreview(lastMessage.body, lastMessage.sender_id !== conversation.customer_id)
                        : lastMessage.body
                      : "New conversation · no messages yet"}
                  </p>
                </button>
              );
            })}
          </div>
        </aside>

        <section className={`${mobileDashboard || mobileInbox ? "hidden" : "flex"} min-h-0 flex-col overflow-hidden bg-[#18191A] md:flex`}>
          {!selectedConversation ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <div className="text-5xl">🎮</div>
              <h2 className="mt-5 text-2xl font-bold">
                Welcome to TEXAS OG Support
              </h2>
              <p className="mt-3 max-w-md text-sm leading-6 text-gray-400">
                Select a customer conversation from the shared inbox to view
                messages and reply as {agentName}.
              </p>
            </div>
          ) : (
            <>
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-[#242526] px-3 py-3 sm:px-4">
                <div className="flex min-w-0 items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setMobileInbox(true)}
                    aria-label="Back to shared inbox"
                    className="flex w-12 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[#0084FF] transition hover:bg-[#303030] md:hidden"
                  >
                    <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M19 12H5" />
                      <path d="m12 19-7-7 7-7" />
                    </svg>
                    <span className="text-[11px] font-medium">Back</span>
                  </button>

                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#303030] text-sm font-bold text-white">
                    {getCustomerLabel(selectedConversation.customer_id).slice(0, 1).toUpperCase()}
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowCustomerProfile(true)}
                    className="min-w-0 text-left"
                  >
                    <h2 className="truncate text-base font-semibold text-white">
                      {getCustomerLabel(selectedConversation.customer_id)}
                    </h2>
                    <p className={`flex items-center gap-1 text-xs ${
                      isOnline(customerPresence[selectedConversation.customer_id])
                        ? "text-green-400"
                        : "text-gray-400"
                    }`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${
                        isOnline(customerPresence[selectedConversation.customer_id])
                          ? "bg-green-400"
                          : "bg-gray-500"
                      }`} />
                      {isOnline(customerPresence[selectedConversation.customer_id])
                        ? "Online"
                        : customerPresence[selectedConversation.customer_id]
                          ? formatLastSeen(customerPresence[selectedConversation.customer_id].last_seen_at)
                          : "Offline"}
                      <span className="text-gray-500">· View profile</span>
                    </p>
                  </button>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      void call.startCall({
                        conversationId: selectedConversation.id,
                        customerId: selectedConversation.customer_id,
                        customerName: getCustomerLabel(selectedConversation.customer_id),
                      })
                    }
                    disabled={!canReply || call.state !== "idle"}
                    aria-label="Voice call"
                    title="Voice call"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#0084FF] transition hover:bg-[#303030] disabled:opacity-40"
                  >
                    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.8a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.84.58 2.8.7A2 2 0 0 1 22 16.92Z" />
                    </svg>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowMessageSearch((previous) => !previous);
                      setMessageSearch("");
                    }}
                    aria-label="Search messages"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#0084FF] transition hover:bg-[#303030]"
                  >
                    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <circle cx="11" cy="11" r="7" />
                      <path d="m20 20-4-4" />
                    </svg>
                  </button>
                </div>
              </div>

              {showMessageSearch && (
                <div className="shrink-0 border-b border-white/5 bg-[#242526] px-3 py-2">
                  <div className="flex items-center gap-2">
                    <input
                      value={messageSearch}
                      onChange={(event) => setMessageSearch(event.target.value)}
                      placeholder="Search messages in this conversation..."
                      className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#303030] px-4 py-3 text-sm text-white outline-none focus:border-[#0084FF]"
                    />
                    {messageSearch && (
                      <button
                        type="button"
                        onClick={() => setMessageSearch("")}
                        aria-label="Clear message search"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-lg text-slate-300 hover:bg-white/20"
                      >
                        ×
                      </button>
                    )}
                  </div>
                  {messageSearch && (
                    <p className="mt-2 text-xs text-slate-400">
                      {filteredSelectedMessages.length} matching {filteredSelectedMessages.length === 1 ? "message" : "messages"}
                    </p>
                  )}
                </div>
              )}

              {showCustomerProfile && (
                <div className="shrink-0 border-b border-white/10 bg-[#242526] p-4">
                  <div className="mb-4 flex items-center justify-between">
                    <h3 className="text-base font-semibold text-white">
                      Customer profile
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowCustomerProfile(false)}
                      className="rounded-full px-3 py-1 text-sm text-gray-300 hover:bg-[#303030]"
                    >
                      Close ×
                    </button>
                  </div>

                  <div className="mb-4">
                    <p className="text-sm font-semibold text-white">
                      {getCustomerLabel(selectedConversation.customer_id)}
                    </p>
                    <p className="text-xs text-gray-400">
                      Customer account
                    </p>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-gray-300">
                      Private customer nickname
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <input
                        value={nicknameInput}
                        onChange={(e) => setNicknameInput(e.target.value)}
                        placeholder="Enter a private nickname"
                        className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#303030] px-3 py-2 text-sm text-white placeholder:text-gray-400"
                      />
                      <button
                        type="button"
                        onClick={saveCustomerNickname}
                        disabled={savingNickname || !nicknameInput.trim()}
                        className="rounded-lg bg-[#0084FF] px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                      >
                        Save
                      </button>
                      {nicknames[selectedConversation.customer_id] && (
                        <button
                          type="button"
                          onClick={clearCustomerNickname}
                          disabled={savingNickname}
                          className="rounded-lg bg-[#303030] px-3 py-2 text-sm text-white disabled:opacity-50"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  {(showModerationControls || canBlockCustomers || canMuteCustomers) && (
                    <div className="mt-4 border-t border-white/10 pt-3">
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">
                        Customer controls
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {(showModerationControls || canBlockCustomers) && (
                          <button
                            type="button"
                            disabled={moderationLoading}
                            onClick={() => void updateCustomerControl("is_blocked", !supportControl?.is_blocked)}
                            className="rounded-lg border border-red-500/30 px-3 py-2 text-sm font-semibold text-red-300 disabled:opacity-50"
                          >
                            {supportControl?.is_blocked ? "Unblock customer" : "Block customer"}
                          </button>
                        )}
                        {(showModerationControls || canMuteCustomers) && (
                          <button
                            type="button"
                            disabled={moderationLoading}
                            onClick={() => void updateCustomerControl("is_muted", !supportControl?.is_muted)}
                            className="rounded-lg border border-yellow-500/30 px-3 py-2 text-sm font-semibold text-yellow-300 disabled:opacity-50"
                          >
                            {supportControl?.is_muted ? "Unmute customer" : "Mute customer"}
                          </button>
                        )}
                      </div>

                      {supportControl?.is_blocked && (
                        <p className="mt-3 text-xs font-semibold text-red-400">
                          BLOCKED · Customer cannot send support messages
                        </p>
                      )}
                      {supportControl?.is_muted && (
                        <p className="mt-1 text-xs font-semibold text-yellow-400">
                          MUTED · Support notifications silenced
                        </p>
                      )}
                    </div>
                  )}

                  {showModerationControls && (
                    <div className="mt-5 border-t border-red-500/20 pt-4">
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-red-400">
                        Danger zone
                      </p>

                      <p className="mb-3 text-xs text-gray-400">
                        Permanently delete this conversation and its messages,
                        reactions, and attachment records. This action cannot
                        be undone.
                      </p>

                      <button
                        type="button"
                        onClick={() => setShowDeleteConfirm(true)}
                        disabled={deletingConversation}
                        className="w-full rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-300 hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {deletingConversation
                          ? "Permanently deleting..."
                          : "Permanently delete conversation"}
                      </button>

                      {deleteConversationError && (
                        <p className="mt-2 text-xs text-red-400">
                          {deleteConversationError}
                        </p>
                      )}
                    </div>
                  )}

                </div>
              )}

              <div
                ref={messagesContainerRef}
                onScroll={(event) => {
                  const element = event.currentTarget;
                  const nearBottom =
                    element.scrollHeight - element.scrollTop - element.clientHeight < 80;

                  isNearBottomRef.current = nearBottom;

                  if (nearBottom) {
                    setNewIncomingCount(0);
                  }
                }}
                className="relative min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain bg-[#18191A] p-3"
                style={{
                  backgroundImage:
                    "linear-gradient(rgba(24,25,26,0.78), rgba(24,25,26,0.78)), url('/Texas-OG-chat-bg.png')",
                  backgroundPosition: "center",
                  backgroundSize: "cover",
                  backgroundRepeat: "no-repeat",
                  backgroundAttachment: "local",
                }}
              >
                {filteredSelectedMessages.map((item) => {
                  // Call history (missed call, call length) shows as a small card.
                  const callLog = parseCallLog(item.body);
                  if (callLog) {
                    return (
                      <CallLogRow
                        key={item.id}
                        id={item.id}
                        body={item.body}
                        isOutgoing={item.sender_id !== selectedConversation.customer_id}
                        createdAt={item.created_at}
                      />
                    );
                  }

                  // Message ownership is relative to the currently signed-in agent.
                  // Only messages authored by this agent appear on the outgoing/right side.
                  // Customer messages and messages from another agent appear incoming/left.
                 const isCustomerMessage =
  item.sender_id === selectedConversation.customer_id;

const isMine = !isCustomerMessage;
                  const hasMedia = attachments.some(
                    (attachment) => attachment.message_id === item.id
                  );
                  const repliedMessage = item.reply_to_id
                    ? messages.find((message) => message.id === item.reply_to_id)
                    : null;
                  const messageReactions = reactions.filter(
                    (reaction) => reaction.message_id === item.id
                  );
                  const reactionCounts = reactionEmojis.map((emoji) => ({
                    emoji,
                    count: messageReactions.filter((reaction) => reaction.emoji === emoji).length,
                    selected: messageReactions.some(
                      (reaction) => reaction.emoji === emoji && reaction.user_id === agentId
                    ),
                  })).filter((reaction) => reaction.count > 0);

                  return (
                    <div
                      key={item.id}
                      id={`message-${item.id}`}
                      onContextMenu={(event) => {
                        event.preventDefault();
                        setReactionPopupMessageId(item.id);
                      }}
                      onTouchStart={(event) => {
                        const touch = event.touches[0];
                        touchStart.current = { x: touch.clientX, y: touch.clientY };
                      }}
                      onTouchEnd={(event) => {
                        if (!touchStart.current) return;
                        const touch = event.changedTouches[0];
                        const deltaX = touch.clientX - touchStart.current.x;
                        const deltaY = Math.abs(touch.clientY - touchStart.current.y);
                        touchStart.current = null;

                        if (deltaX > 65 && deltaY < 45) {
                          setReplyToMessage(item);
                          setReactionPopupMessageId(null);
                          setReactionPickerMessageId(null);
                        }
                      }}
                      className={`relative flex ${
                        isMine ? "justify-end" : "justify-start"
                      }`}
                    >
                      <div className="relative max-w-[75%]">
                        {reactionPopupMessageId === item.id && (
                          <div className={`absolute bottom-full z-50 mb-2 w-44 overflow-hidden rounded-xl border border-white/10 bg-[#303030] p-1 shadow-2xl ${
                            isMine ? "right-0" : "left-0"
                          }`}>
                            <button
                              type="button"
                              onClick={() => {
                                setReplyToMessage(item);
                                setReactionPopupMessageId(null);
                              }}
                              className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-white hover:bg-white/10"
                            >
                              <span>↩</span> Reply
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReactionPickerMessageId(item.id);
                                setReactionPopupMessageId(null);
                              }}
                              className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-white hover:bg-white/10"
                            >
                              <span>☺</span> React
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(item.body);
                                  setCopiedMessageId(item.id);
                                  window.setTimeout(() => setCopiedMessageId(null), 1800);
                                } catch (error) {
                                  console.error("Could not copy message:", error);
                                  setError("Could not copy message.");
                                }
                                setReactionPopupMessageId(null);
                              }}
                              className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-white hover:bg-white/10"
                            >
                              <span>▢</span> {copiedMessageId === item.id ? "Copied ✓" : "Copy"}
                            </button>
                          </div>
                        )}

                        {reactionPickerMessageId === item.id && (
                          <div className={`absolute bottom-full z-50 mb-3 grid grid-cols-6 gap-1 rounded-full border border-white/10 bg-[#303030]/95 px-3 py-2 shadow-[0_8px_24px_rgba(0,0,0,0.28)] backdrop-blur-md animate-in fade-in zoom-in-95 duration-150 ${
                            isMine ? "right-0" : "left-0"
                          }`}>
                            {reactionEmojis.map((emoji) => (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() => {
                                  void toggleReaction(item.id, emoji);
                                  setReactionPickerMessageId(null);
                                }}
                                className="flex h-9 w-9 items-center justify-center rounded-full text-xl leading-none transition-transform duration-150 hover:scale-125 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
                                aria-label={`React with ${emoji}`}
                              >
                                {emoji}
                              </button>
                            ))}
                          </div>
                        )}

                        <div
                          className={`rounded-2xl transition-all duration-300 ${
                            hasMedia ? "p-0.5" : "px-3 py-1.5"
                          } ${
                            highlightedMessageId === item.id ? "ring-2 ring-yellow-300 bg-yellow-500/20 shadow-lg shadow-yellow-400/20" : ""
                          } ${
                            isMine
                              ? "rounded-br-sm bg-[#0084FF] text-white"
                              : "rounded-bl-sm border border-white/10 bg-[#303030] text-white"
                          }`}
                        >

                          {repliedMessage && (
                            <button
                              type="button"
                              onClick={() => {
                                const original = document.getElementById(`message-${repliedMessage.id}`);
                                if (!original) return;
                                original.scrollIntoView({ behavior: "smooth", block: "center" });
                                setHighlightedMessageId(repliedMessage.id);
                                window.setTimeout(() => {
                                  setHighlightedMessageId((current) =>
                                    current === repliedMessage.id ? null : current
                                  );
                                }, 1800);
                              }}
                              className="mb-1.5 block w-full rounded-lg border-l-2 border-yellow-300 bg-black/20 px-2 py-1.5 text-left transition-colors hover:bg-black/35"
                              title="Jump to original message"
                            >
                              <p className="text-[10px] font-semibold text-yellow-200">
                                {repliedMessage.sender_id === selectedConversation.customer_id
                                  ? getCustomerLabel(selectedConversation.customer_id)
                                  : "Texas-OG · Support team"}
                              </p>
                              <p className="mt-0.5 line-clamp-2 whitespace-pre-wrap break-words text-xs text-white/75">
                                {repliedMessage.body}
                              </p>
                            </button>
                          )}

                          {attachments
                            .filter((attachment) => attachment.message_id === item.id && attachment.signedUrl)
                            .map((attachment) => (
                              <div key={attachment.id} className="mb-1">
                                {attachment.mime_type.startsWith("image/") ? (
                                  <div className="flex flex-col items-start gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (attachment.signedUrl) {
                                          window.history.pushState(
                                            { ...(window.history.state || {}), gamebookImageViewer: true },
                                            "",
                                            window.location.href
                                          );
                                          fullScreenImageRef.current = attachment.signedUrl;
                                          setFullScreenImage(attachment.signedUrl);
                                          setFullScreenImageName(attachment.file_name);
                                        }
                                      }}
                                      className="block cursor-zoom-in"
                                    >
                                      <img
                                        src={attachment.signedUrl}
                                        alt={attachment.file_name}
                                        className="h-auto max-h-64 w-auto max-w-[260px] rounded-xl object-contain"
                                      />
                                    </button>
                                  </div>
                                ) : attachment.mime_type.startsWith("video/") ? (
                                  <video
                                    src={attachment.signedUrl}
                                    controls
                                    playsInline
                                    className="max-h-48 max-w-[220px] rounded-lg"
                                  />
                                ) : null}
                              </div>
                            ))}

                          {/* Text and time share one line, like WhatsApp. */}
                          <p
                            className={`min-w-0 whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-[14px] leading-5 ${
                              hasMedia ? "px-2 pb-1" : ""
                            }`}
                          >
                            {item.body !== "📷 Photo" &&
                              item.body !== "🎥 Video" &&
                              (isEmojiOnlyMessage(item.body) ? (
                                <span className="align-middle text-2xl leading-none">{item.body}</span>
                              ) : (
                                item.body
                              ))}
                            <span className="ml-3 inline-flex items-center gap-1 whitespace-nowrap align-baseline text-[10px] leading-none opacity-70">
                              {new Date(item.created_at).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                              {isMine && (
                                <span
                                  className={
                                    item.failed
                                      ? "text-red-300"
                                      : item.pending
                                        ? "text-white/50"
                                        : item.read_at
                                          ? "text-sky-300"
                                          : "text-white/60"
                                  }
                                >
                                  {item.failed
                                    ? "Failed"
                                    : item.pending
                                      ? "Sending…"
                                      : item.read_at || item.delivered_at
                                        ? "✓✓"
                                        : "✓"}
                                </span>
                              )}
                            </span>
                          </p>

                          {reactionCounts.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {reactionCounts.map((reaction) => (
                                <button
                                  key={reaction.emoji}
                                  type="button"
                                  onClick={() => void toggleReaction(item.id, reaction.emoji)}
                                  className={`rounded-full border px-2 py-0.5 text-xs ${
                                    reaction.selected
                                      ? "border-sky-400 bg-sky-400/20"
                                      : "border-white/10 bg-black/20"
                                  }`}
                                >
                                  {reaction.emoji}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {filteredSelectedMessages.length === 0 && (
                  <p className="py-10 text-center text-sm text-gray-500">
                    {messageSearch.trim()
                      ? "No matching messages found."
                      : "No messages in this conversation yet."}
                  </p>
                )}

                {/* Floating "new messages" button: stays on screen while scrolling. */}
                {newIncomingCount > 0 && (
                  <div className="sticky bottom-0 z-30 h-0">
                    <button
                      type="button"
                      onClick={() => {
                        const container = messagesContainerRef.current;
                        if (container) {
                          container.scrollTo({
                            top: container.scrollHeight,
                            behavior: "smooth",
                          });
                        }
                        isNearBottomRef.current = true;
                        setNewIncomingCount(0);
                      }}
                      aria-label={`Scroll to ${newIncomingCount} new messages`}
                      className="absolute bottom-3 right-1 flex items-center gap-2 rounded-full bg-[#0084FF] px-4 py-2 text-sm font-semibold text-white shadow-xl"
                    >
                      <span>↓</span>
                      <span>
                        {newIncomingCount} new {newIncomingCount === 1 ? "message" : "messages"}
                      </span>
                    </button>
                  </div>
                )}
              </div>

              <form
                onSubmit={sendReply}
                className="shrink-0 border-t border-white/10 bg-[#242526] p-3"
              >
                {replyToMessage && (
                  <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border-l-2 border-yellow-300 bg-[#303030] px-3 py-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-yellow-200">
                        Replying to {replyToMessage.sender_id === selectedConversation.customer_id
                          ? getCustomerLabel(selectedConversation.customer_id)
                          : "Texas-OG · Support team"}
                      </p>
                      <p className="mt-1 truncate text-xs text-gray-300">
                        {replyToMessage.body}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReplyToMessage(null)}
                      className="shrink-0 rounded-full px-2 py-1 text-gray-300 hover:bg-white/10"
                      aria-label="Cancel reply"
                    >
                      ✕
                    </button>
                  </div>
                )}
                {selectedUploadFile && (
                  <div className="mb-3 flex items-center justify-between rounded-lg bg-white/5 px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm text-white">
                        📎 {selectedUploadFile.name}
                      </p>
                      <p className="text-xs text-gray-400">
                        {(selectedUploadFile.size / (1024 * 1024)).toFixed(2)} MB
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedUploadFile(null);
                        if (fileInputRef.current) fileInputRef.current.value = "";
                      }}
                      className="ml-3 text-gray-300 hover:text-white"
                      title="Remove attachment"
                    >
                      ×
                    </button>
                  </div>
                )}
                {showEmojiPicker && (
                  <div className="mb-3 grid grid-cols-8 gap-2 rounded-xl border border-white/10 bg-[#303030] p-3">
                    {chatEmojis.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => setReply((current) => current + emoji)}
                        className="rounded-lg p-1 text-xl hover:bg-white/10"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime"
                  hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0] ?? null;
                    setSelectedUploadFile(file);
                    setError("");
                  }}
                />

                <div className="flex items-center gap-1.5 rounded-full bg-[#303030] p-1.5">
                  <button
                    type="button"
                    onClick={() => setShowEmojiPicker((current) => !current)}
                    disabled={!canReply}
                    className="shrink-0 rounded-full px-2 text-xl text-[#0084FF] hover:bg-white/10 disabled:opacity-50"
                    aria-label="Open emoji picker"
                  >
                    😊
                  </button>

                  <input
                    value={reply}
                    onChange={(event) => setReply(event.target.value)}
                    disabled={!canReply}
                    placeholder={
                      canReply
                        ? `Reply as ${agentName}...`
                        : "You have view-only access to this conversation."
                    }
                    className="min-w-0 flex-1 bg-transparent px-2 py-2 text-sm text-white outline-none placeholder:text-slate-500 disabled:opacity-50"
                  />

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={!canReply || sending || uploading}
                    className="shrink-0 rounded-full px-2 py-2 text-lg text-[#0084FF] hover:bg-white/10 disabled:opacity-50"
                    title="Attach photo or video"
                    aria-label="Attach photo or video"
                  >
                    📎
                  </button>

                  <button
                    type="submit"
                    disabled={
                      !canReply ||
                      sending ||
                      uploading ||
                      (!reply.trim() && !selectedUploadFile)
                    }
                    className="shrink-0 rounded-full bg-[#0084FF] px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-40"
                  >
                    {sending ? "..." : "Send ↗"}
                  </button>
                </div>
              </form>
            </>
          )}
        </section>
      </div>

      {error && (
        <div className="fixed bottom-4 left-4 right-4 rounded-xl border border-red-500/30 bg-red-950 p-4 text-sm text-red-200 md:left-auto md:max-w-xl">
          {error}
        </div>
      )}
      {fullScreenImage && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/95 p-4"
          onClick={closeFullScreenImage}
        >
          <button
            type="button"
            onClick={(event) => { event.stopPropagation(); closeFullScreenImage(); }}
            className="absolute right-5 top-5 text-3xl text-white"
            aria-label="Close full-screen image"
          >
            ×
          </button>

          <div
            className="flex max-h-full max-w-full flex-col items-center gap-3"
            onClick={(event) => event.stopPropagation()}
          >
            <img
              src={fullScreenImage}
              alt={fullScreenImageName}
              className="max-h-[80vh] max-w-full object-contain"
            />

            <a
              href={fullScreenImage}
              download={fullScreenImageName}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg bg-white/10 px-4 py-2 text-sm text-white hover:bg-white/20"
            >
              ⬇ Download photo
            </a>
          </div>
        </div>
      )}

      {/* FLOATING MESSAGE NOTIFICATION */}
      {toast && (
        <div
          onTouchStart={(event) => {
            const touch = event.touches[0];
            toastTouchStart.current = { x: touch.clientX, y: touch.clientY };
          }}
          onTouchMove={(event) => {
            if (!toastTouchStart.current) return;
            const touch = event.touches[0];
            setToastOffset({
              x: touch.clientX - toastTouchStart.current.x,
              y: Math.min(0, touch.clientY - toastTouchStart.current.y),
            });
          }}
          onTouchEnd={() => {
            const { x, y } = toastOffset;
            toastTouchStart.current = null;

            // Swipe left, right, or up to dismiss.
            if (Math.abs(x) > 60 || y < -30) {
              setToast(null);
            }
            setToastOffset({ x: 0, y: 0 });
          }}
          onTouchCancel={() => {
            toastTouchStart.current = null;
            setToastOffset({ x: 0, y: 0 });
          }}
          style={{
            transform: `translate(calc(-50% + ${toastOffset.x}px), ${toastOffset.y}px)`,
            opacity: Math.max(0.3, 1 - Math.abs(toastOffset.x) / 250),
            touchAction: "none",
          }}
          className="fixed left-1/2 top-3 z-[9998] flex w-[min(92vw,380px)] items-center gap-2 rounded-2xl border border-white/10 bg-[#303030] p-3 shadow-2xl"
        >
          <button
            type="button"
            onClick={() => {
              setSelectedId(toast.conversationId);
              setMobileDashboard(false);
              setMobileInbox(false);
              setToast(null);
            }}
            className="flex min-w-0 flex-1 items-center gap-3 text-left"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#18191A] font-bold">
              {toast.title.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">{toast.title}</p>
              <p className="truncate text-xs text-slate-300">{toast.text}</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-lg text-gray-300 hover:bg-white/10"
          >
            ×
          </button>
        </div>
      )}

      {showDeleteConfirm && selectedConversation && (
        <div className="fixed inset-0 z-[10001] flex items-center justify-center bg-black/70 p-5 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-conversation-title"
            className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#18191A] p-6 shadow-2xl"
          >
            <h2
              id="delete-conversation-title"
              className="text-lg font-bold text-white"
            >
              PERMANENTLY DELETE this conversation with{" "}
              {getCustomerLabel(selectedConversation.customer_id)}?
            </h2>

            <p className="mt-3 text-sm text-slate-400">
              This cannot be undone.
            </p>

            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-semibold text-white hover:bg-white/10"
              >
                No
              </button>
              <button
                type="button"
                onClick={() => void permanentlyDeleteConversation()}
                disabled={deletingConversation}
                className="flex-1 rounded-xl border border-red-400/40 bg-red-500/20 px-4 py-3 text-sm font-semibold text-red-200 hover:bg-red-500/30 disabled:opacity-50"
              >
                {deletingConversation ? "Deleting..." : "Yes"}
              </button>
            </div>
          </div>
        </div>
      )}

      <CallOverlay call={call} />
    </main>
  );
}