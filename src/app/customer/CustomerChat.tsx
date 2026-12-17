"use client";
import { CallLogRow, parseCallLog } from "@/components/CallLog";
import { useCall, CallOverlay } from "@/components/CallKit";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import PresenceTracker from "@/components/PresenceTracker";
import { isOnline, formatLastSeen } from "@/lib/presence/status";
import NotificationSetup from "@/components/NotificationSetup";
import { showLocalNotification } from "@/lib/supabase/notify";

type Props = {
  username: string;
};

type Tab = "chats" | "password" | "media";

type Note = {
  id: string;
  title: string;
  description: string;
  icon: string | null;
  sort_order: number;
};

type Announcement = {
  id: string;
  title: string;
  description: string;
  created_at: string;
};

type ChatReaction = {
  id: string;
  message_id: string;
  user_id: string;
  emoji: string;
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
type ChatMessage = {
  id: string;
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
// Default profile picture. Put the image in the "public" folder with this name.
// A picture saved in the admin portal (portal_settings) replaces it.
const DEFAULT_SUPPORT_AVATAR = "/Texas-OG-profile.jpeg";

const fallbackDescription =
  "Welcome to Customer Support, powered by Texas-OG. We are here to help you with questions, account assistance, technical issues and general enquiries. Contact our support team through this private conversation whenever you need assistance.";

function noteIcon(icon: string | null) {
  const icons: Record<string, string> = {
    clock: "◷",
    message: "◉",
    shield: "◆",
    info: "⌘",
  };

  return icons[icon || ""] || "✦";
}

function Icon({ name }: { name: string }) {
  const common = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className: "h-5 w-5",
  };

  if (name === "arrow-left") {
    return (
      <svg viewBox="0 0 24 24" {...common}>
        <path d="M19 12H5" />
        <path d="m12 19-7-7 7-7" />
      </svg>
    );
  }

  if (name === "lock") {
    return (
      <svg viewBox="0 0 24 24" {...common}>
        <rect x="4" y="10" width="16" height="11" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3" />
        <path d="M12 14v3" />
      </svg>
    );
  }

  if (name === "phone") {
    return (
      <svg viewBox="0 0 24 24" {...common}>
        <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.8a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.84.58 2.8.7A2 2 0 0 1 22 16.92Z" />
      </svg>
    );
  }

  if (name === "video") {
    return (
      <svg viewBox="0 0 24 24" {...common}>
        <rect x="3" y="6" width="13" height="12" rx="2" />
        <path d="m16 10 5-3v10l-5-3" />
      </svg>
    );
  }

  if (name === "search") {
    return (
      <svg viewBox="0 0 24 24" {...common}>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4-4" />
      </svg>
    );
  }

  if (name === "image") {
    return (
      <svg viewBox="0 0 24 24" {...common}>
        <rect x="3" y="3" width="18" height="18" rx="3" />
        <circle cx="8.5" cy="8.5" r="1.5" />
        <path d="m21 15-5-5L5 21" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" {...common}>
      <path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z" />
    </svg>
  );
}

export default function CustomerChat({ username }: Props) {
  const [tab, setTab] = useState<Tab>("chats");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [passwordSuccess, setPasswordSuccess] = useState("");
  const [mobileDashboard, setMobileDashboard] = useState(false);
  const mobileDashboardRef = useRef(false);
  const [showProfile, setShowProfile] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);

  const chatEmojis = [
    "😀", "😂", "🥰", "😍", "😊", "😉",
    "😭", "😎", "🤔", "😮", "😢", "🙏",
    "👍", "👎", "👏", "🙌", "❤️", "🔥",
    "🎉", "💯", "✨", "💪", "🤝", "😘",
  ];
  const [replyToMessage, setReplyToMessage] = useState<ChatMessage | null>(null);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const [description, setDescription] = useState(fallbackDescription);
  const [displayName, setDisplayName] = useState("Texas-OG");
  const [profilePictureUrl, setProfilePictureUrl] = useState(DEFAULT_SUPPORT_AVATAR);
  const [welcomeMessage, setWelcomeMessage] = useState("");
  const [notes, setNotes] = useState<Note[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [conversationId, setConversationId] = useState<string | null>(null);
  const [assignedAgentId, setAssignedAgentId] = useState<string | null>(null);
  const [agentPresence, setAgentPresence] = useState<{ last_seen_at: string } | null>(null);

  useEffect(() => {
    if (!assignedAgentId) {
      setAgentPresence(null);
      return;
    }

    const supabase = createClient();
    let active = true;

    async function loadAgentPresence() {
      const { data, error } = await supabase
        .from("user_presence")
        .select("last_seen_at")
        .eq("user_id", assignedAgentId)
        .maybeSingle();

      if (error) {
        console.error("Could not load agent presence:", error);
        return;
      }

      if (active) setAgentPresence(data);
    }

    void loadAgentPresence();

    const channel = supabase
      .channel(`agent-presence-${assignedAgentId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "user_presence",
          filter: `user_id=eq.${assignedAgentId}`,
        },
        (payload) => {
          if (!active) return;

          if (payload.eventType === "DELETE") {
            setAgentPresence(null);
          } else {
            setAgentPresence(
              payload.new as { last_seen_at: string }
            );
          }
        }
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [assignedAgentId]);


  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);
  const previousMessageIdsRef = useRef<Set<string> | null>(null);
  const [newIncomingCount, setNewIncomingCount] = useState(0);
  const trackedConversationIdRef = useRef<string | null>(null);

  // FLOATING NOTIFICATION (toast) for new agent messages
  const [toast, setToast] = useState<{ id: string; text: string } | null>(null);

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
  const skipImagePopRef = useRef(false);

  const closeFullScreenImage = () => {
    fullScreenImageRef.current = null;
    setFullScreenImage(null);
    if (window.history.state?.gamebookImageViewer) {
      skipImagePopRef.current = true;
      window.history.back();
    }
  };

  const [fullScreenImageName, setFullScreenImageName] = useState("photo.jpg");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [reactions, setReactions] = useState<ChatReaction[]>([]);
  const [contextMenuMessageId, setContextMenuMessageId] = useState<string | null>(null);
  const [reactionPickerMessageId, setReactionPickerMessageId] = useState<string | null>(null);
  const [messagesLoading, setMessagesLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [messageError, setMessageError] = useState("");
  const [messageDiagnostic, setMessageDiagnostic] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");

  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError("");
    setPasswordSuccess("");

    if (newPassword.length < 8) {
      setPasswordError("Your new password must be at least 8 characters.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError("The new passwords do not match.");
      return;
    }

    setPasswordLoading(true);

    try {
      const supabase = createClient();
      const { data: authData, error: authError } = await supabase.auth.getUser();
      const email = authData.user?.email;

      if (authError || !email) {
        throw new Error("We could not verify your account. Please log in again.");
      }

      // Verify the current password before changing it.
      const { error: verifyError } = await supabase.auth.signInWithPassword({
        email,
        password: currentPassword,
      });

      if (verifyError) {
        throw new Error("Your current password is incorrect.");
      }

      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (updateError) throw updateError;

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordSuccess("Your password has been changed successfully.");
    } catch (error) {
      setPasswordError(
        error instanceof Error ? error.message : "Unable to change your password."
      );
    } finally {
      setPasswordLoading(false);
    }
  }

  // Keep mobile Dashboard and Chat navigation inside the Customer portal.
  useEffect(() => {
    mobileDashboardRef.current = mobileDashboard;
  }, [mobileDashboard]);

  useEffect(() => {
    const isMobile = () =>
      window.matchMedia("(max-width: 767px)").matches;

    const customerUrl =
      window.location.pathname +
      window.location.search +
      window.location.hash;

    if (
      isMobile() &&
      window.history.state?.gamebookCustomerEntry !== "dashboard"
    ) {
      // Add a hidden Customer entry underneath the Dashboard entry.
      window.history.pushState(
        {
          ...(window.history.state || {}),
          gamebookCustomerEntry: "guard"
        },
        "",
        customerUrl
      );

      window.history.pushState(
        {
          ...(window.history.state || {}),
          gamebookCustomerEntry: "dashboard"
        },
        "",
        customerUrl
      );
    }

    const handleBack = (event: PopStateEvent) => {
      if (skipImagePopRef.current) {
        skipImagePopRef.current = false;
        event.stopImmediatePropagation();
        return;
      }
      if (fullScreenImageRef.current) {
        event.stopImmediatePropagation();
        fullScreenImageRef.current = null;
        setFullScreenImage(null);
        return;
      }

      if (!isMobile()) return;

      event.stopImmediatePropagation();

      if (!mobileDashboardRef.current) {
        // Chat → Dashboard.
        mobileDashboardRef.current = true;
        setMobileDashboard(true);
        setShowProfile(false);
        setShowSearch(false);
      } else {
        // Dashboard → Hidden Customer entry → restore Dashboard.
        window.history.pushState(
          {
            ...(window.history.state || {}),
            gamebookCustomerEntry: "dashboard"
          },
          "",
          customerUrl
        );
      }
    };

    window.addEventListener("popstate", handleBack, true);

    return () => {
      window.removeEventListener("popstate", handleBack, true);
    };
  }, []);

  // LOAD PROFILE, NOTES AND ANNOUNCEMENTS
  useEffect(() => {
    let active = true;
    const supabase = createClient();

    async function loadContent() {
      const [settings, noteData, announcementData] = await Promise.all([
        supabase
          .from("portal_settings")
          .select("profile_description, display_name, profile_picture_url, welcome_message")
          .eq("id", 1)
          .maybeSingle(),

        supabase
          .from("portal_notes")
          .select("id, title, description, icon, sort_order")
          .eq("is_published", true)
          .order("sort_order", { ascending: true }),

        supabase
          .from("portal_announcements")
          .select("id, title, description, created_at")
          .eq("is_published", true)
          .order("created_at", { ascending: false }),
      ]);

      if (!active) return;

      if (settings.error || noteData.error || announcementData.error) {
        console.error("Portal content loading error:", {
          settings: settings.error,
          notes: noteData.error,
          announcements: announcementData.error,
        });

        setLoadError("Some support information could not be loaded.");
      }

      if (settings.data?.profile_description) {
        setDescription(settings.data.profile_description);
        setDisplayName(settings.data.display_name && settings.data.display_name !== "Texas-OG" && settings.data.display_name !== "Luna Wheel" ? settings.data.display_name : "Texas-OG");
        setProfilePictureUrl(settings.data.profile_picture_url || DEFAULT_SUPPORT_AVATAR);
        setWelcomeMessage(settings.data.welcome_message || "");
      }

      if (noteData.data) setNotes(noteData.data);
      if (announcementData.data) setAnnouncements(announcementData.data);

      setLoading(false);
    }

    loadContent();

    return () => {
      active = false;
    };
  }, []);

  // LOAD OR CREATE CUSTOMER CONVERSATION AND LOAD MESSAGES
  useEffect(() => {
    let active = true;
    let channel: ReturnType<ReturnType<typeof createClient>["channel"]> | null =
      null;
    let refreshInterval: ReturnType<typeof setInterval> | null = null;

    const supabase = createClient();

    async function loadConversation() {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (!active) return;

      if (userError || !user) {
        setMessageError("Please log in again to use support chat.");
        setMessagesLoading(false);
        return;
      }

      // Staff accounts must not use the customer portal: send them to their own
      // portal so no customer conversation is created for them.
      const { data: roleRow } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .maybeSingle();

      if (!active) return;

      if (roleRow?.role === "admin") {
        window.location.replace("/admin");
        return;
      }

      if (roleRow?.role === "agent") {
        window.location.replace("/agent");
        return;
      }

      setCurrentUserId(user.id);
      const customerUserId = user.id;

      // Open the conversation from a notification, or the latest conversation.
      const requestedConversationId = new URLSearchParams(
        window.location.search
      ).get("conversation");

      let conversationQuery = supabase
        .from("conversations")
        .select("id, agent_id")
        .eq("customer_id", user.id);

      if (requestedConversationId) {
        conversationQuery = conversationQuery.eq("id", requestedConversationId);
      } else {
        conversationQuery = conversationQuery
          .order("created_at", { ascending: false })
          .limit(1);
      }

      const { data: existingConversation, error: conversationError } =
        await conversationQuery.maybeSingle();

      if (!active) return;

      if (conversationError) {
        console.error("Conversation loading error:", conversationError);
        setMessageError("Could not open your support conversation.");
        setMessagesLoading(false);
        return;
      }

      let activeConversationId = existingConversation?.id;
      let activeAgentId: string | null = existingConversation?.agent_id ?? null;

      // Never create a new conversation for an invalid notification link.
      if (requestedConversationId && !activeConversationId) {
        setMessageError("This conversation could not be found or you do not have access.");
        setMessagesLoading(false);
        return;
      }

      // Create a conversation if the customer does not have one.
      if (!activeConversationId) {
        const { data: newConversation, error: createError } = await supabase
          .from("conversations")
          .insert({
            customer_id: user.id,
            agent_id: null,
            status: "open",
          })
          .select("id, agent_id")
          .single();

        if (!active) return;

        if (createError || !newConversation) {
          console.error("Conversation creation error:", createError);
          setMessageError("Could not create your support conversation.");
          setMessagesLoading(false);
          return;
        }

        activeConversationId = newConversation.id;
        activeAgentId = newConversation.agent_id;
      }

      if (!active) return;

      setConversationId(activeConversationId);
      setAssignedAgentId(activeAgentId);

      // Load saved messages.
      async function loadConversationMessages() {
        const { data, error } = await supabase
          .from("messages")
          .select("id, sender_id, body, created_at, read_at, delivered_at, reply_to_id")
          .eq("conversation_id", activeConversationId)
          .order("created_at", { ascending: true });

        if (!active) return;

        if (error) {
          console.error("Message loading error:", error);
          setMessageError("Could not load your messages.");
          return;
        }

        const incomingUndelivered = (data || []).filter(
          (item) => item.sender_id !== customerUserId && !item.delivered_at
        );

        if (incomingUndelivered.length > 0) {
          const deliveredAt = new Date().toISOString();
          const { data: updatedMessages, error: deliveryError } = await supabase
            .from("messages")
            .update({ delivered_at: deliveredAt })
            .eq("conversation_id", activeConversationId)
            .neq("sender_id", customerUserId)
            .is("delivered_at", null)
            .select("id");

          if (deliveryError) {
            console.error("Could not record message delivery:", deliveryError);
          } else {
            const deliveredIds = new Set(
              (updatedMessages || []).map((item) => item.id)
            );

            for (const item of data || []) {
              if (deliveredIds.has(item.id)) {
                item.delivered_at = deliveredAt;
              }
            }
          }
        }

        // Mark incoming support messages as read when the customer opens the chat.
        const incomingUnread = (data || []).filter(
          (item) => item.sender_id !== customerUserId && !item.read_at
        );

        if (incomingUnread.length > 0) {
          const readAt = new Date().toISOString();

          const { data: readMessages, error: readError } = await supabase
            .from("messages")
            .update({ read_at: readAt })
            .eq("conversation_id", activeConversationId)
            .neq("sender_id", customerUserId)
            .is("read_at", null)
            .select("id");

          if (readError) {
            console.error("Could not record message read status:", readError);
          } else {
            const readIds = new Set(
              (readMessages || []).map((item) => item.id)
            );

            for (const item of data || []) {
              if (readIds.has(item.id)) {
                item.read_at = readAt;
              }
            }
          }
        }
        const { data: attachmentData, error: attachmentLoadError } = await supabase
          .from("message_attachments")
          .select("*")
          .eq("conversation_id", activeConversationId);

        if (attachmentLoadError) {
          console.error("Attachment loading error:", attachmentLoadError);
        }

        const attachmentsWithUrls = await Promise.all(
          (attachmentData || []).map(async (attachment) => {
            const { data: signedData, error: signedError } = await supabase.storage
              .from("chat-attachments")
              .createSignedUrl(attachment.file_path, 3600);

            if (signedError) {
              console.error("Could not create attachment URL:", signedError);
            }

            return {
              ...attachment,
              signedUrl: signedData?.signedUrl || "",
            };
          })
        );

        setAttachments(attachmentsWithUrls);
        setMessages((previous) => {
          const serverMessages = data || [];
          const pendingMessages = previous.filter(
            (item) =>
              item.pending &&
              !serverMessages.some((serverItem) => serverItem.id === item.id)
          );

          return [...serverMessages, ...pendingMessages];
        });

        // Load shared emoji reactions for the conversation messages.
        const messageIds = (data || []).map((item) => item.id);

        if (messageIds.length === 0) {
          setReactions([]);
        } else {
          const { data: reactionData, error: reactionError } = await supabase
            .from("message_reactions")
            .select("id, message_id, user_id, emoji")
            .in("message_id", messageIds);

          if (reactionError) {
            console.error("Reaction loading error:", reactionError);
          } else if (active) {
            setReactions(reactionData || []);
          }
        }
      }

      await loadConversationMessages();

      if (!active) return;

      // Listen for new messages from customers and agents.
      channel = supabase
        .channel(`customer-chat-${activeConversationId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "messages",
            filter: `conversation_id=eq.${activeConversationId}`,
          },
          () => {
            void loadConversationMessages();
          }
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "message_reactions",
          },
          () => {
            void loadConversationMessages();
          }
        )
        .subscribe((status) => {
          if (status === "CHANNEL_ERROR") {
            console.error("Realtime message connection failed.");
          }
        });

      // Realtime is the primary delivery path. This light polling fallback keeps
      // both sides in sync if the browser or Supabase realtime connection drops.
      refreshInterval = setInterval(() => {
        void loadConversationMessages();
      }, 3000);

      setMessagesLoading(false);
    }

    void loadConversation();

    return () => {
      active = false;

      if (channel) {
        void supabase.removeChannel(channel);
      }
      if (refreshInterval) clearInterval(refreshInterval);
    };
  }, []);



  // SEND MESSAGE — temporary diagnostics for authenticated user and conversation ownership.
  async function sendMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const text = message.trim();
    const selectedFile = fileInputRef.current?.files?.[0] ?? null;

    if ((!text && !selectedFile) || !conversationId || sending || uploading) return;

    if (selectedFile) {
      const allowedTypes = [
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/gif",
        "video/mp4",
        "video/quicktime",
      ];

      if (!allowedTypes.includes(selectedFile.type)) {
        setMessageError("Only supported photos and videos are allowed.");
        return;
      }

      if (selectedFile.size > 50 * 1024 * 1024) {
        setMessageError("File size must be under 50 MB.");
        return;
      }
    }
    const optimisticId = `pending-${crypto.randomUUID()}`;

    // Show text messages immediately, before waiting for Supabase.
    const optimisticMessage: ChatMessage | null = !selectedFile
      ? {
          id: optimisticId,
          sender_id: currentUserId || "",
          body: text,
          created_at: new Date().toISOString(),
          read_at: null,
          delivered_at: null,
          reply_to_id: replyToMessage?.id ?? null,
          pending: true,
        }
      : null;

    if (optimisticMessage) {
      setMessages((previous) => [...previous, optimisticMessage]);
      setMessage("");
      setReplyToMessage(null);
    }

    const markOptimisticFailed = () => {
      if (!optimisticMessage) return;

      setMessages((previous) =>
        previous.map((item) =>
          item.id === optimisticId
            ? { ...item, pending: false, failed: true }
            : item
        )
      );
    };

    setSending(true);
    setMessageError("");
    setMessageDiagnostic("");

    const supabase = createClient();

    try {
      // Reuse the authenticated user already loaded by the chat.
      const authenticatedUserId = currentUserId;

      if (!authenticatedUserId) {
        setMessageError("Please log in again to send messages.");
        markOptimisticFailed();
        return;
      }

      const { data, error } = await supabase
        .from("messages")
        .insert({
          conversation_id: conversationId,
          sender_id: authenticatedUserId,
          body: text || (selectedFile?.type.startsWith("video/") ? "🎥 Video" : "📷 Photo"),
          reply_to_id: replyToMessage?.id ?? null,
        })
        .select("id, sender_id, body, created_at, read_at, delivered_at, reply_to_id")
        .single();

      if (error) {
        console.error("Gamebook message INSERT failed:", {
          code: error.code,
          message: error.message,
          details: error.details,
          hint: error.hint,
          authenticatedUserId,
          conversationId,
        });
        markOptimisticFailed();
        setMessageError(
          `${error.code || "SEND_ERROR"} — ${error.message}${error.details ? ` — ${error.details}` : ""}`
        );
        return;
      }

      if (data && selectedFile) {
        setUploading(true);

        try {
          const safeFileName = selectedFile.name.replace(/[^a-zA-Z0-9._-]/g, "_");
          const filePath = `${conversationId}/${data.id}/${crypto.randomUUID()}-${safeFileName}`;

          const { error: uploadError } = await supabase.storage
            .from("chat-attachments")
            .upload(filePath, selectedFile, {
              contentType: selectedFile.type,
              upsert: false,
            });

          if (uploadError) {
            setMessageError(`File upload failed: ${uploadError.message}`);
            return;
          }

          const { error: attachmentError } = await supabase
            .from("message_attachments")
            .insert({
              message_id: data.id,
              conversation_id: conversationId,
              uploaded_by: authenticatedUserId,
              file_path: filePath,
              file_name: selectedFile.name,
              mime_type: selectedFile.type,
              file_size: selectedFile.size,
            });

          if (attachmentError) {
            await supabase.storage.from("chat-attachments").remove([filePath]);
            setMessageError(`Attachment record failed: ${attachmentError.message}`);
            return;
          }
        } finally {
          setUploading(false);
        }
      }

      // Replace the temporary message with the real database message.
      if (data) {
        setMessages((previous) => {
          const withoutTemporary = previous.filter(
            (item) => item.id !== optimisticId
          );

          if (withoutTemporary.some((item) => item.id === data.id)) {
            return withoutTemporary;
          }

          return [...withoutTemporary, data];
        });
      }

      // Clear the composer without waiting for push notifications.
      setMessage("");
      setSelectedUploadFile(null);

      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      setReplyToMessage(null);
      setMessageDiagnostic("");

      // Notify agents after updating the chat UI.
      if (data?.id) {
        void fetch("/api/push/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            conversationId,
            messageId: data.id,
          }),
        }).catch((notificationError) => {
          console.warn("Could not send push notifications:", notificationError);
        });
      }

    } catch (error) {
      console.error("Unexpected Gamebook send error:", error);
      setMessageError(error instanceof Error ? error.message : "Unexpected error while sending message.");
    } finally {
      setSending(false);
    }
  }

  // Add, change, or remove the customer's emoji reaction.
  async function toggleReaction(messageId: string, emoji: string) {
    if (!currentUserId) return;

    const supabase = createClient();
    const existing = reactions.find(
      (item) => item.message_id === messageId && item.user_id === currentUserId
    );

    if (existing?.emoji === emoji) {
      const { error } = await supabase
        .from("message_reactions")
        .delete()
        .eq("id", existing.id);

      if (error) {
        console.error("Could not remove reaction:", error);
        return;
      }

      setReactions((previous) =>
        previous.filter((item) => item.id !== existing.id)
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
        console.error("Could not update reaction:", error);
        return;
      }

      setReactions((previous) =>
        previous.map((item) => item.id === existing.id ? data : item)
      );
      return;
    }

    const { data, error } = await supabase
      .from("message_reactions")
      .insert({
        message_id: messageId,
        user_id: currentUserId,
        emoji,
      })
      .select("id, message_id, user_id, emoji")
      .single();

    if (error) {
      console.error("Could not add reaction:", error);
      return;
    }

    setReactions((previous) => [...previous, data]);
  }

  // TRACK NEW MESSAGES: auto-scroll, "new messages" counter, floating toast
  useEffect(() => {
    if (!conversationId) return;

    if (trackedConversationIdRef.current !== conversationId) {
      trackedConversationIdRef.current = conversationId;
      previousMessageIdsRef.current = new Set(messages.map((item) => item.id));
      isNearBottomRef.current = true;
      setNewIncomingCount(0);
      return;
    }

    if (!previousMessageIdsRef.current) {
      previousMessageIdsRef.current = new Set(messages.map((item) => item.id));
      return;
    }

    const previousIds = previousMessageIdsRef.current;
    const newMessages = messages.filter((item) => !previousIds.has(item.id));

    previousMessageIdsRef.current = new Set(messages.map((item) => item.id));

    if (newMessages.length === 0) return;

    if (isNearBottomRef.current) {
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
        (item) => item.sender_id !== currentUserId && !item.pending
      ).length;

      if (incomingCount > 0) {
        setNewIncomingCount((count) => count + incomingCount);
      }
    }
  }, [messages, conversationId, currentUserId]);

  // FLOATING NOTIFICATION: shows when a NEW message arrives from support.
  const seenMessageIdsRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (messagesLoading || !currentUserId) return;

    // First run after loading: remember existing messages, don't notify.
    if (!seenMessageIdsRef.current) {
      seenMessageIdsRef.current = new Set(messages.map((m) => m.id));
      return;
    }

    const seen = seenMessageIdsRef.current;
    const fresh = messages.filter((m) => !seen.has(m.id));
    if (fresh.length === 0) return;
    fresh.forEach((m) => seen.add(m.id));

    const incoming = fresh.filter(
      (m) => m.sender_id !== currentUserId && !m.pending
    );
    if (incoming.length === 0) return;

    const last = incoming[incoming.length - 1];
    const preview = parseCallLog(last.body)
      ? "📞 Call update"
      : last.body.length > 80
        ? last.body.slice(0, 80) + "…"
        : last.body;

    setToast({ id: last.id, text: preview });

    if (document.visibilityState === "hidden") {
      void showLocalNotification(displayName, preview, {
        tag: "gamebook-message",
      });
    }
  }, [messages, messagesLoading, currentUserId, displayName]);

  const filteredMessages = messages.filter((item) =>
    item.body.toLowerCase().includes(search.toLowerCase())
  );

  const call = useCall({
    userId: currentUserId,
    role: "customer",
    conversationId,
    myName: username,
    peerLabel: displayName,
  });

  function startCall(type: "voice" | "video") {
    if (type === "video") {
      alert("Video calling is coming soon.");
      return;
    }
    void call.startCall();
  }

  const iconButton =
    "flex h-10 w-10 items-center justify-center rounded-full text-[#B7E49A] transition hover:bg-[#080D1D]";

  return (
    <main className="flex h-dvh flex-col overflow-hidden bg-[#080D1D] text-[#DCE8D0]">
      {currentUserId && <PresenceTracker userId={currentUserId} />}
      <div className="pointer-events-none fixed inset-0 bg-[#080D1D]" />

      <div className="relative mx-auto flex h-full min-h-0 w-full max-w-7xl flex-col overflow-hidden p-0 sm:p-6">

        {/* HEADER */}
        <header className={`${mobileDashboard ? "flex" : "hidden md:flex"} shrink-0 items-center justify-between border-b border-white/10 px-3 py-3 sm:px-4 sm:py-4`}>
          <div>
            <h1 className="m-0 text-xl font-extrabold leading-none tracking-[0.12em] text-[#687454] sm:text-2xl sm:tracking-[0.16em]">
              TEXAS-OG
            </h1>
      
          </div>

          <div className="flex items-center gap-3">
            <NotificationSetup />
            <div className="hidden rounded-full border border-[#687454]/60 bg-[#687454]/20 px-4 py-2 text-xs text-[#DCE8D0] sm:block">
              CUSTOMER PORTAL
            </div>
            <button
              type="button"
              disabled={signingOut}
              onClick={async () => {
                setSigningOut(true);
                setSignOutError("");

                try {
                  const supabase = createClient();
                  const { error } = await supabase.auth.signOut();

                  if (error) {
                    throw error;
                  }

                  window.location.href = "/customer/login";
                } catch (error) {
                  console.error("Sign out error:", error);
                  setSignOutError("Could not sign out. Please try again.");
                  setSigningOut(false);
                }
              }}
              className="rounded-full border border-red-400/30 bg-red-500/10 px-4 py-2 text-xs font-semibold text-red-200 transition hover:bg-red-500/20 disabled:cursor-wait disabled:opacity-50"
            >
              {signingOut ? "Signing out..." : "Sign Out"}
            </button>
          </div>
        </header>

        {signOutError && (
          <p className="mt-3 rounded-lg border border-red-400/20 bg-red-400/10 px-4 py-2 text-xs text-red-200">
            {signOutError}
          </p>
        )}

        {loadError && (
          <p className="mt-3 rounded-lg border border-amber-400/20 bg-amber-400/10 px-4 py-2 text-xs text-amber-200">
            {loadError}
          </p>
        )}

        <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] gap-0 overflow-hidden py-0 md:grid-cols-[280px_minmax(0,1fr)] md:grid-rows-1 md:gap-5 md:py-6">

          {/* LEFT SIDEBAR */}
          <aside className={`${mobileDashboard ? "block" : "hidden"} min-h-0 overflow-y-auto rounded-2xl border border-white/10 bg-white/[0.04] p-5 md:block`}>
            <p className="mb-5 text-xs font-bold tracking-[0.2em] text-[#DCE8D0]/45">
              YOUR ACCOUNT
            </p>

            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-[#687454] to-[#B7E49A] text-lg font-bold">
                {username.charAt(0).toUpperCase()}
              </div>

              <div className="min-w-0">
                <p className="truncate font-semibold">{username}</p>
                <p className="text-xs text-emerald-400">Logged in</p>
              </div>
            </div>

            <div className="my-6 border-t border-white/10" />

            <p className="mb-3 text-xs font-bold tracking-[0.2em] text-[#DCE8D0]/45">
              MENU
            </p>

            <nav className="space-y-2">
              {(["chats", "password", "media"] as Tab[]).map((item) => (
                <button
                  key={item}
                  onClick={() => {
                    if (
                      window.matchMedia("(max-width: 767px)").matches &&
                      mobileDashboardRef.current
                    ) {
                      window.history.pushState(
                        {
                          ...(window.history.state || {}),
                          gamebookCustomerEntry: "chat"
                        },
                        "",
                        window.location.href
                      );
                    }

                    mobileDashboardRef.current = false;
                    setTab(item);
                    setMobileDashboard(false);
                    setShowProfile(false);
                    setShowSearch(false);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl p-3 text-left capitalize transition ${
                    tab === item
                      ? "border border-[#687454]/60 bg-[#687454]/25"
                      : "text-[#DCE8D0]/65 hover:bg-white/5"
                  }`}
                >
                  {item === "chats" && <Icon name="chat" />}
                  {item === "password" && <Icon name="lock" />}
                  {item === "media" && <Icon name="image" />}
                  {item === "media" ? "Media & Files" : item === "password" ? "Change Password" : "Chats"}
                </button>
              ))}
            </nav>

            <div className="my-6 border-t border-white/10" />

            <p className="mb-3 text-xs font-bold tracking-[0.2em] text-[#DCE8D0]/45">
              CONVERSATION
            </p>

            <button
              onClick={() => {
                setTab("chats");
                setShowProfile(true);
              }}
              className="flex w-full items-center gap-3 rounded-xl border border-[#687454]/60 bg-[#687454]/20 p-3 text-left transition hover:bg-[#687454]/35"
            >
              <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-[#687454] to-[#B7E49A] text-lg">
                {profilePictureUrl ? (
                  <img
                    src={profilePictureUrl}
                    alt="Texas-OG"
                    onError={() => setProfilePictureUrl("")}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  "🎧"
                )}
              </div>

              <div>
                <p className="font-semibold">Texas-OG</p>
                <p className="text-xs text-[#DCE8D0]">Support chat</p>
              </div>
            </button>

            {/* SHORT NOTES */}
            <div className="mt-6 rounded-xl border border-[#687454]/50 bg-[#080D1D] p-4">
              <div className="mb-4 flex items-center justify-between">
                <p className="text-xs font-bold tracking-[0.15em] text-[#B7E49A]">
                  SHORT NOTES
                </p>
                <span className="text-[#B7E49A]">✦</span>
              </div>

              <div className="space-y-4">
                {loading && (
                  <p className="text-xs text-[#DCE8D0]/45">Loading notes...</p>
                )}

                {!loading && notes.length === 0 && (
                  <p className="text-xs text-[#DCE8D0]/45">
                    No support notes published.
                  </p>
                )}

                {notes.map((note) => (
                  <div key={note.id} className="flex items-start gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#687454]/20 text-[#B7E49A]">
                      {noteIcon(note.icon)}
                    </div>

                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#DCE8D0]">
                        {note.title}
                      </p>
                      <p className="mt-1 text-[11px] leading-5 text-[#DCE8D0]/65">
                        {note.description}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <p className="mt-4 border-t border-white/10 pt-3 text-center text-[10px] text-[#DCE8D0]/45">
                GAMEBOOK SUPPORT INFORMATION
              </p>
            </div>

            <div className="mt-5 rounded-xl bg-black/20 p-4">
              <p className="text-sm font-semibold">Need assistance?</p>
              <p className="mt-2 text-xs leading-5 text-[#DCE8D0]/65">
                {welcomeMessage || "Send Texas-OG a message whenever you need help."}
              </p>
            </div>
          </aside>

          {/* MAIN CHAT PANEL */}
          <section className={`${mobileDashboard ? "hidden" : "flex"} min-h-0 flex-col overflow-hidden rounded-none border-0 bg-[#000000] shadow-none md:flex md:rounded-2xl md:border md:border-white/10 md:shadow-2xl md:shadow-black/40`}>

            {/* CHAT HEADER */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-[#000000] px-3 py-3 sm:px-4">
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    if (
                      window.matchMedia("(max-width: 767px)").matches &&
                      !mobileDashboardRef.current
                    ) {
                      window.history.back();
                    } else {
                      mobileDashboardRef.current = true;
                      setMobileDashboard(true);
                    }
                    setShowProfile(false);
                    setShowSearch(false);
                  }}
                  className="flex w-12 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[#B7E49A] transition hover:bg-[#080D1D] md:hidden"
                  aria-label="Back to dashboard"
                >
                  <Icon name="arrow-left" />
                  <span className="text-[11px] font-medium">Back</span>
                </button>

                <button
                  onClick={() => {
                    setShowProfile(!showProfile);
                    setShowSearch(false);
                  }}
                  className="flex min-w-0 items-center gap-2.5 text-left hover:opacity-80"
                >
                  <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#080D1D]">
                    <span aria-hidden="true" className="absolute bottom-0 right-0 z-10 h-3 w-3 rounded-full border-2 border-[#000000] bg-green-500" />
                    {profilePictureUrl ? (
                      <img
                        src={profilePictureUrl}
                        alt="Texas-OG"
                        onError={() => setProfilePictureUrl("")}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      "♙"
                    )}
                  </div>

                  <div className="min-w-0">
                    <h2 className="truncate text-[15px] font-semibold text-[#DCE8D0]">
                      {displayName}
                    </h2>
                    <p className="flex items-center gap-1 text-[11px] text-green-400">
                      <span className="h-1.5 w-1.5 rounded-full bg-green-400" />
                      Online
                    </p>
                  </div>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => startCall("voice")}
                  title="Voice call"
                  aria-label="Voice call"
                  className={iconButton}
                >
                  <Icon name="phone" />
                </button>

                <button
                  onClick={() => startCall("video")}
                  title="Video call"
                  aria-label="Video call"
                  className={iconButton}
                >
                  <Icon name="video" />
                </button>

                <button
                  onClick={() => {
                    setShowSearch(!showSearch);
                    setSearch("");
                    setShowProfile(false);
                  }}
                  title="Search chat"
                  aria-label="Search chat"
                  className={iconButton}
                >
                  <Icon name="search" />
                </button>

              </div>
            </div>

            {/* Enable-notifications prompt (the page header is hidden on phones) */}
            <div className="border-b border-white/10 bg-[#000000] px-3 py-2 empty:hidden">
              <NotificationSetup />
            </div>

            {/* TEXAS-OG PROFILE */}
            {showProfile && (
              <div className="max-h-[75vh] overflow-y-auto border-b border-white/10 bg-[#000000] p-5 sm:p-8">
                <div className="text-center">
                  <div className="mx-auto flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border border-[#687454]/60 bg-gradient-to-br from-[#687454] to-[#B7E49A]">
                    {profilePictureUrl ? (
                      <img
                        src={profilePictureUrl}
                        alt={displayName}
                        onError={() => setProfilePictureUrl("")}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      "♧"
                    )}
                  </div>

                  <h2 className="mt-4 text-2xl font-bold">{displayName}</h2>

                  <p className="mt-1 text-sm text-[#B7E49A]">
                    Official Chat Support
                  </p>
                </div>

                <div className="mx-auto mt-7 max-w-2xl rounded-2xl border border-white/10 bg-white/[0.04] p-5">
                  <h3 className="mb-3 text-sm font-bold tracking-wider text-[#B7E49A]">
                    ABOUT TEXAS-OG
                  </h3>

                  <p className="text-sm leading-7 text-[#DCE8D0]/80">
                    {description}
                  </p>
                </div>

                <div className="mx-auto mt-6 max-w-2xl">
                  <h3 className="mb-4 text-sm font-bold tracking-wider text-[#B7E49A]">
                    SHORT NOTES
                  </h3>

                  <div className="grid gap-3 sm:grid-cols-2">
                    {notes.map((note) => (
                      <article
                        key={note.id}
                        className="rounded-xl border border-white/10 bg-white/[0.04] p-4"
                      >
                        <h4 className="text-sm font-semibold">{note.title}</h4>
                        <p className="mt-2 text-xs leading-5 text-[#DCE8D0]/65">
                          {note.description}
                        </p>
                      </article>
                    ))}
                  </div>
                </div>

                <div className="mx-auto mt-7 max-w-2xl">
                  <h3 className="mb-4 text-sm font-bold tracking-wider text-[#B7E49A]">
                    ANNOUNCEMENTS & UPDATES
                  </h3>

                  <div className="space-y-3">
                    {loading && (
                      <p className="text-xs text-[#DCE8D0]/45">
                        Loading announcements...
                      </p>
                    )}

                    {!loading && announcements.length === 0 && (
                      <p className="text-xs text-[#DCE8D0]/45">
                        No announcements published.
                      </p>
                    )}

                    {announcements.map((item) => (
                      <article
                        key={item.id}
                        className="rounded-xl border border-white/10 bg-white/[0.04] p-4"
                      >
                        <h4 className="font-semibold">{item.title}</h4>

                        <p className="mt-2 text-sm leading-6 text-[#DCE8D0]/65">
                          {item.description}
                        </p>

                        <p className="mt-3 text-[10px] text-[#B7E49A]">
                          {new Date(item.created_at).toLocaleDateString()}
                        </p>
                      </article>
                    ))}
                  </div>
                </div>

                <div className="mt-7 flex flex-wrap justify-center gap-3">
                  <button
                    onClick={() => startCall("voice")}
                    className="flex items-center gap-2 rounded-xl border border-[#687454]/60 bg-[#687454]/25 px-5 py-3 text-sm text-[#DCE8D0]"
                  >
                    <Icon name="phone" /> Voice call
                  </button>

                  <button
                    onClick={() => startCall("video")}
                    className="flex items-center gap-2 rounded-xl border border-[#687454]/60 bg-[#687454]/25 px-5 py-3 text-sm text-[#DCE8D0]"
                  >
                    <Icon name="video" /> Video call
                  </button>
                </div>

                <div className="mt-5 text-center">
                  <button
                    onClick={() => setShowProfile(false)}
                    className="text-xs text-[#DCE8D0]/65 hover:text-[#DCE8D0]"
                  >
                    Back to conversation
                  </button>
                </div>
              </div>
            )}

            {/* SEARCH */}
            {showSearch && tab === "chats" && !showProfile && (
              <div className="border-b border-white/10 p-3">
                <div className="flex items-center gap-2">
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search messages in this chat..."
                    className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#080D1D] px-4 py-3 text-sm outline-none focus:border-[#B7E49A]"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch("")}
                      aria-label="Clear search"
                      title="Clear search"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-lg text-[#DCE8D0]/80 hover:bg-white/20"
                    >
                      ×
                    </button>
                  )}
                </div>
                {search && (
                  <p className="mt-2 text-xs text-[#DCE8D0]/65">
                    {filteredMessages.length} matching {filteredMessages.length === 1 ? "message" : "messages"}
                  </p>
                )}
              </div>
            )}

            {/* CHAT / CALLS / MEDIA CONTENT */}
            <div
              className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[#080D1D] p-3 sm:p-5"
              style={{
                backgroundImage:
                  "linear-gradient(rgba(8,13,29,0.82), rgba(8,13,29,0.82)), url('/Texas-OG-chat-bg.png')",
                backgroundPosition: "center",
                backgroundSize: "cover",
                backgroundRepeat: "no-repeat",
              }}
            >

              {!showProfile && tab === "chats" && (
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                  {messagesLoading ? (
                    <div className="flex flex-1 items-center justify-center text-sm text-[#DCE8D0]/65">
                      Loading your conversation...
                    </div>
                  ) : filteredMessages.length === 0 ? (
                    <div className="flex flex-1 flex-col items-center justify-center text-center">
                      <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-full border border-[#687454]/60 bg-[#687454]/20 text-4xl">
                        🎮
                      </div>

                      <h3 className="text-xl font-bold">
                        Welcome to Texas-OG, {username}!
                      </h3>

                      <p className="mt-3 max-w-md text-sm leading-6 text-[#DCE8D0]/65">
                        {welcomeMessage || "This is your private support conversation with Texas-OG. Start a conversation whenever you need help."}
                      </p>

                      {search && (
                        <p className="mt-4 text-xs text-[#DCE8D0]/45">
                          No matching messages found.
                        </p>
                      )}

                      <div className="mt-6 rounded-full border border-[#687454]/50 bg-[#687454]/20 px-4 py-2 text-xs text-[#DCE8D0]">
                        ✦ Your Gamebook support space
                      </div>
                    </div>
                  ) : (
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
                      className="relative min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain py-2"
                    >
                      {filteredMessages.map((item) => {
                        const callLog = parseCallLog(item.body);
                        if (callLog) {
                          return (
                            <CallLogRow
                              key={item.id}
                              id={item.id}
                              body={item.body}
                              isOutgoing={item.sender_id === currentUserId}
                              createdAt={item.created_at}
                            />
                          );
                        }
                        // Only the authenticated customer's own messages are outgoing/right aligned.
                        const isMine = item.sender_id === currentUserId;
                        const hasMedia = attachments.some(
                          (attachment) => attachment.message_id === item.id
                        );
                        const repliedMessage = item.reply_to_id
                          ? messages.find((original) => original.id === item.reply_to_id)
                          : null;

                        return (
                          <div
                            key={item.id}
                            id={`message-${item.id}`}
                            onContextMenu={(event) => {
                              event.preventDefault();
                              setContextMenuMessageId(item.id);
                              setReactionPickerMessageId(null);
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
                              }
                            }}
                            className={`flex rounded-2xl transition-all duration-300 ${
                              isMine ? "justify-end" : "justify-start"
                            } ${
                              highlightedMessageId === item.id
                                ? "ring-2 ring-yellow-300 bg-yellow-500/10"
                                : ""
                            }`}
                          >
                            <div
                              className={`w-fit min-w-0 max-w-[70%] rounded-2xl ${
                                hasMedia
                                  ? "border border-white/10 bg-transparent p-1 text-[#DCE8D0]"
                                  : isMine
                                    ? "px-3 py-2 rounded-br-sm bg-[#B7E49A] text-[#080D1D]"
                                    : "px-3 py-2 rounded-bl-sm bg-[#080D1D] text-[#DCE8D0]"
                              }`}
                            >
                              {repliedMessage && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const original = document.getElementById(`message-${repliedMessage.id}`);
                                    if (!original) return;

                                    original.scrollIntoView({
                                      behavior: "smooth",
                                      block: "center",
                                    });

                                    setHighlightedMessageId(repliedMessage.id);

                                    window.setTimeout(() => {
                                      setHighlightedMessageId((current) =>
                                        current === repliedMessage.id ? null : current
                                      );
                                    }, 1800);
                                  }}
                                  className="mb-2 block w-full rounded-lg border-l-2 border-yellow-300 bg-black/20 px-2 py-1.5 text-left hover:bg-black/35"
                                  title="Jump to original message"
                                >
                                  <p className="text-[10px] font-semibold text-yellow-200">
                                    {repliedMessage.sender_id === currentUserId
                                      ? "You"
                                      : "Texas-OG · Support"}
                                  </p>
                                  <p className="mt-0.5 line-clamp-2 whitespace-pre-wrap break-words text-xs text-[#DCE8D0]/75">
                                    {repliedMessage.body}
                                  </p>
                                </button>
                              )}
                              {attachments
                                .filter((attachment) => attachment.message_id === item.id && attachment.signedUrl)
                                .map((attachment) => (
                                  <div
                                    key={attachment.id}
                                    className="mb-2 max-w-full rounded-lg border border-white/10 p-0.5"
                                  >
                                    {attachment.mime_type.startsWith("image/") ? (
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
                                          className="h-32 w-32 rounded-lg object-cover"
                                        />
                                      </button>
                                    ) : attachment.mime_type.startsWith("video/") ? (
                                      <video
                                        src={attachment.signedUrl}
                                        controls
                                        playsInline
                                        className="max-h-72 max-w-full rounded-xl"
                                      />
                                    ) : null}
                                  </div>
                                ))}

                              {/* MESSAGE TEXT — emoji-only messages are now compact */}
                              <p className="min-w-0 whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-[14px] leading-5">
                                {!hasMedia &&
                                  (isEmojiOnlyMessage(item.body) ? (
                                    <span className="align-middle text-2xl leading-none">{item.body}</span>
                                  ) : (
                                    item.body
                                  ))}
                                <span className="ml-3 inline-flex items-center gap-1 whitespace-nowrap align-baseline text-[10px] opacity-70">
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
                                            ? "text-[#DCE8D0]/60"
                                            : item.read_at
                                              ? "text-sky-300"
                                              : "text-[#DCE8D0]/60"
                                      }
                                    >
                                      {item.failed
                                        ? "Failed"
                                        : item.pending
                                          ? "Sending..."
                                          : item.read_at || item.delivered_at
                                            ? "✓✓"
                                            : "✓"}
                                    </span>
                                  )}
                                </span>
                              </p>

                              {reactions.some((reaction) => reaction.message_id === item.id) && (
                                <div className="mt-1 flex flex-wrap gap-1">
                                  {Array.from(
                                    new Set(
                                      reactions
                                        .filter((reaction) => reaction.message_id === item.id)
                                        .map((reaction) => reaction.emoji)
                                    )
                                  ).map((emoji) => {
                                    const emojiReactions = reactions.filter(
                                      (reaction) =>
                                        reaction.message_id === item.id &&
                                        reaction.emoji === emoji
                                    );
                                    const reactedByMe = emojiReactions.some(
                                      (reaction) => reaction.user_id === currentUserId
                                    );

                                    return (
                                      <button
                                        key={emoji}
                                        type="button"
                                        onClick={() => void toggleReaction(item.id, emoji)}
                                        className={`rounded-full border px-2 py-0.5 text-xs transition ${
                                          reactedByMe
                                            ? "border-[#B7E49A] bg-[#687454]/30 text-[#DCE8D0]"
                                            : "border-white/15 bg-black/20 hover:bg-white/10"
                                        }`}
                                        title={reactedByMe ? "Remove your reaction" : "React with this emoji"}
                                      >
                                        {emoji} {emojiReactions.length}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>

                            {contextMenuMessageId === item.id && (
                              <div className="absolute z-30 mt-2 rounded-xl border border-white/10 bg-[#080D1D] p-1 shadow-xl">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReplyToMessage(item);
                                    setContextMenuMessageId(null);
                                  }}
                                  className="block w-full rounded-lg px-3 py-2 text-left text-xs text-[#DCE8D0] hover:bg-white/10"
                                >
                                  Reply
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReactionPickerMessageId(item.id);
                                    setContextMenuMessageId(null);
                                  }}
                                  className="block w-full rounded-lg px-3 py-2 text-left text-xs text-[#DCE8D0] hover:bg-white/10"
                                >
                                  React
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
                                    }
                                  }}
                                  className="block w-full rounded-lg px-3 py-2 text-left text-xs text-[#DCE8D0] hover:bg-white/10"
                                >
                                  {copiedMessageId === item.id ? "Copied ✓" : "Copy"}
                                </button>
                              </div>
                            )}

                            {reactionPickerMessageId === item.id && (
                              <div className="absolute z-30 mt-2 flex max-w-[min(90vw,320px)] flex-wrap gap-2 rounded-2xl border border-white/10 bg-[#080D1D] p-2 shadow-xl">
                                {["👍", "❤️", "😂", "😮", "😢", "🙏", "🔥", "🎉", "👏", "😍", "🙌", "💯"].map((emoji) => (
                                  <button
                                    key={emoji}
                                    type="button"
                                    onClick={() => {
                                      void toggleReaction(item.id, emoji);
                                      setReactionPickerMessageId(null);
                                    }}
                                    className="flex h-10 w-10 items-center justify-center rounded-full text-xl hover:bg-white/10 active:bg-white/20"
                                  >
                                    {emoji}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                      {newIncomingCount > 0 && (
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
                          className="absolute bottom-4 right-4 z-30 flex h-11 min-w-11 items-center justify-center gap-2 rounded-full bg-[#B7E49A] px-3 text-[#080D1D] shadow-xl"
                        >
                          <span className="text-lg">↓</span>
                          <span className="text-xs font-semibold">{newIncomingCount}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {!showProfile && tab === "password" && (
                <div className="flex flex-1 items-center justify-center overflow-y-auto py-6">
                  <form
                    onSubmit={handleChangePassword}
                    className="w-full max-w-md rounded-2xl border border-white/10 bg-[#080D1D]/95 p-6 shadow-xl"
                  >
                    <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#687454]/50 bg-[#687454]/20 text-[#B7E49A]">
                      <Icon name="lock" />
                    </div>

                    <h3 className="text-xl font-bold">Change Password</h3>
                    <p className="mt-2 text-sm text-[#DCE8D0]/65">
                      Keep your Gamebook account secure by using a strong password.
                    </p>

                    <div className="mt-6 space-y-4">
                      <label className="block text-sm text-[#DCE8D0]/80">
                        Current password
                        <input
                          type="password"
                          autoComplete="current-password"
                          required
                          value={currentPassword}
                          onChange={(event) => setCurrentPassword(event.target.value)}
                          className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-[#DCE8D0] outline-none focus:border-[#B7E49A]"
                          placeholder="Enter current password"
                        />
                      </label>

                      <label className="block text-sm text-[#DCE8D0]/80">
                        New password
                        <input
                          type="password"
                          autoComplete="new-password"
                          required
                          minLength={8}
                          value={newPassword}
                          onChange={(event) => setNewPassword(event.target.value)}
                          className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-[#DCE8D0] outline-none focus:border-[#B7E49A]"
                          placeholder="At least 8 characters"
                        />
                      </label>

                      <label className="block text-sm text-[#DCE8D0]/80">
                        Confirm new password
                        <input
                          type="password"
                          autoComplete="new-password"
                          required
                          minLength={8}
                          value={confirmPassword}
                          onChange={(event) => setConfirmPassword(event.target.value)}
                          className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-[#DCE8D0] outline-none focus:border-[#B7E49A]"
                          placeholder="Enter new password again"
                        />
                      </label>
                    </div>

                    {passwordError && (
                      <p role="alert" className="mt-4 rounded-lg border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-300">
                        {passwordError}
                      </p>
                    )}

                    {passwordSuccess && (
                      <p role="status" className="mt-4 rounded-lg border border-emerald-400/20 bg-emerald-400/10 p-3 text-sm text-emerald-300">
                        {passwordSuccess}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={passwordLoading}
                      className="mt-6 w-full rounded-xl bg-gradient-to-r from-[#687454] to-[#B7E49A] px-5 py-3 text-sm font-semibold text-[#080D1D] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {passwordLoading ? "Updating password..." : "Update Password"}
                    </button>
                  </form>
                </div>
              )}

              {!showProfile && tab === "media" && (
                <div className="flex flex-1 flex-col items-center justify-center text-center">
                  <div className="flex h-20 w-20 items-center justify-center rounded-full border border-[#687454]/50 bg-[#687454]/20 text-[#B7E49A]">
                    <Icon name="image" />
                  </div>

                  <h3 className="mt-5 text-xl font-bold">Media & Files</h3>

                  <p className="mt-2 max-w-sm text-sm text-[#DCE8D0]/65">
                    Photos, videos and documents shared in your conversation
                    with Texas-OG will appear here.
                  </p>

                  <div className="mt-6 grid w-full max-w-sm grid-cols-3 gap-3">
                    {["Photos", "Videos", "Files"].map((label) => (
                      <div
                        key={label}
                        className="rounded-xl border border-white/10 bg-white/5 p-4"
                      >
                        <div className="text-2xl text-[#B7E49A]">
                          {label === "Photos"
                            ? "▧"
                            : label === "Videos"
                              ? "▶"
                              : "▤"}
                        </div>

                        <p className="mt-2 text-xs text-[#DCE8D0]/65">{label}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* MESSAGE INPUT */}
            {tab === "chats" && !showProfile && (
              <form
                className="shrink-0 border-t border-white/10 bg-[#000000] p-3"
                onSubmit={sendMessage}
              >
                {messageError && (
                  <div className="mb-2 rounded-lg border border-red-400/20 bg-red-400/10 px-3 py-2 text-xs text-red-300">
                    <p>{messageError}</p>
                    {messageDiagnostic && (
                      <pre className="mt-2 whitespace-pre-wrap break-all border-t border-red-300/20 pt-2 font-mono text-[10px] leading-5 text-red-200">
                        {messageDiagnostic}
                      </pre>
                    )}
                  </div>
                )}

                {replyToMessage && (
                  <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border-l-2 border-yellow-300 bg-[#080D1D] px-3 py-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-yellow-200">
                        Replying to {replyToMessage.sender_id === currentUserId
                          ? "your message"
                          : "Texas-OG · Support"}
                      </p>
                      <p className="mt-1 truncate text-xs text-[#DCE8D0]/80">
                        {replyToMessage.body}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReplyToMessage(null)}
                      className="shrink-0 rounded-full px-2 py-1 text-[#DCE8D0]/80 hover:bg-white/10"
                      aria-label="Cancel reply"
                    >
                      ✕
                    </button>
                  </div>
                )}
                {selectedUploadFile && (
                  <div className="mb-3 flex items-center justify-between rounded-xl border border-[#687454]/60 bg-[#687454]/20 p-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[#DCE8D0]">
                        {selectedUploadFile.type.startsWith("video/") ? "🎥 " : "📷 "}
                        {selectedUploadFile.name}
                      </p>
                      <p className="text-xs text-[#DCE8D0]/65">
                        {(selectedUploadFile.size / (1024 * 1024)).toFixed(2)} MB · Ready to send
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedUploadFile(null);
                        if (fileInputRef.current) {
                          fileInputRef.current.value = "";
                        }
                      }}
                      className="ml-3 rounded-full px-3 py-1 text-[#DCE8D0] hover:bg-white/10"
                      aria-label="Remove attachment"
                    >
                      ✕
                    </button>
                  </div>
                )}
                <div className="relative flex items-center gap-2 rounded-full bg-[#080D1D] p-1.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    onChange={(event) => {
                      const file = event.target.files?.[0] ?? null;
                      setSelectedUploadFile(file);
                      setMessageError("");
                    }}
                    accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime"
                    hidden
                  />
                  {showEmojiPicker && (
                    <div className="absolute bottom-full left-0 mb-3 grid grid-cols-8 gap-2 rounded-xl border border-white/10 bg-[#080D1D] p-3 shadow-xl">
                      {chatEmojis.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => setMessage((current) => current + emoji)}
                          className="rounded-lg p-1 text-xl hover:bg-white/10"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowEmojiPicker((current) => !current)}
                    disabled={messagesLoading || !conversationId || sending}
                    className="shrink-0 rounded-full px-2 text-xl text-[#B7E49A] hover:bg-white/10"
                    aria-label="Open emoji picker"
                  >
                    😊
                  </button>
                  <input
                    value={message}
                    onChange={(event) => {
                      setMessage(event.target.value);
                      setMessageError("");
                    }}
                    placeholder="Type your message..."
                    disabled={messagesLoading || !conversationId || sending}
                    className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm text-[#DCE8D0] outline-none placeholder:text-[#DCE8D0]/45 disabled:opacity-50"
                  />

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={messagesLoading || !conversationId || sending || uploading}
                    className="rounded-full px-3 py-2 text-sm text-[#B7E49A] hover:bg-white/10 disabled:opacity-50"
                    title="Attach photo or video"
                  >
                    <span>📎</span>
                  </button>
                  <button
                    type="submit"
                    disabled={
                      (!message.trim() && !selectedUploadFile) ||
                      messagesLoading ||
                      !conversationId ||
                      sending ||
                      uploading
                    }
                    className="rounded-full bg-[#B7E49A] px-5 py-2.5 text-sm font-semibold text-[#080D1D] transition hover:brightness-110 disabled:opacity-40"
                  >
                    {sending ? "Sending..." : "Send ↗"}
                  </button>
                </div>

              </form>
            )}
          </section>
        </div>
      </div>

      {fullScreenImage && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/95 p-4"
          onClick={closeFullScreenImage}
        >
          <button
            type="button"
            onClick={(event) => { event.stopPropagation(); closeFullScreenImage(); }}
            className="absolute right-5 top-5 z-10 rounded-full bg-white/10 px-4 py-2 text-2xl text-[#DCE8D0] hover:bg-white/20"
            aria-label="Close image viewer"
          >
            ×
          </button>

          <img
            src={fullScreenImage}
            alt="Full-size attachment"
            className="max-h-full max-w-full object-contain"
            onClick={(event) => event.stopPropagation()}
          />
          <a
            href={fullScreenImage || undefined}
            download={fullScreenImageName}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(event) => event.stopPropagation()}
            className="absolute bottom-6 right-6 rounded-full bg-white px-5 py-3 font-medium text-black shadow-lg"
          >
            ⬇ Download photo
          </a>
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
          className="fixed left-1/2 top-3 z-[9998] flex w-[min(92vw,380px)] items-center gap-2 rounded-2xl border border-white/10 bg-[#080D1D] p-3 shadow-2xl"
        >
          <button
            type="button"
            onClick={() => {
              mobileDashboardRef.current = false;
              setMobileDashboard(false);
              setTab("chats");
              setShowProfile(false);
              setToast(null);
            }}
            className="flex min-w-0 flex-1 items-center gap-3 text-left"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#080D1D]">
              {profilePictureUrl ? (
                <img src={profilePictureUrl} alt="" onError={() => setProfilePictureUrl("")} className="h-full w-full object-cover" />
              ) : (
                "🎧"
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#DCE8D0]">{displayName}</p>
              <p className="truncate text-xs text-[#DCE8D0]/80">{toast.text}</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-lg text-[#DCE8D0]/80 hover:bg-white/10"
          >
            ×
          </button>
        </div>
      )}

      <CallOverlay call={call} avatarUrl={profilePictureUrl} />
    </main>
  );
}