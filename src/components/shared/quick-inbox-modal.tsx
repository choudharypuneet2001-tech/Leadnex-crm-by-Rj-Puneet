"use client";

import { useCallback, useEffect, useState } from "react";
import { ExternalLink, Loader2, MessageSquare, PanelRightClose, PanelRightOpen, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { CONVERSATION_SELECT, normalizeConversation } from "@/lib/inbox/conversations";
import { useRealtime } from "@/hooks/use-realtime";
import { MessageThread } from "@/components/inbox/message-thread";
import { ContactSidebar } from "@/components/inbox/contact-sidebar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type {
  Contact,
  Conversation,
  ConversationStatus,
  Message,
  Tag,
} from "@/types";

export interface QuickInboxModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contactId?: string | null;
  conversationId?: string | null;
  phone?: string | null;
  leadName?: string | null;
  onTagsUpdated?: (contactId: string, tagIds: string[], allTags: Tag[]) => void;
  onContactUpdated?: (contact: Contact) => void;
}

export function QuickInboxModal({
  open,
  onOpenChange,
  contactId,
  conversationId,
  phone,
  leadName,
  onTagsUpdated,
  onContactUpdated,
}: QuickInboxModalProps) {
  const [loading, setLoading] = useState(false);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [contact, setContact] = useState<Contact | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [resyncToken, setResyncToken] = useState(0);
  const [contactPanelOpen, setContactPanelOpen] = useState(true);

  useEffect(() => {
    if (!open) {
      setConversation(null);
      setContact(null);
      setMessages([]);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setConversation(null);
    setContact(null);
    setMessages([]);

    (async () => {
      try {
        const supabase = createClient();
        let rawConv: unknown = null;

        if (conversationId) {
          const { data } = await supabase
            .from("conversations")
            .select(CONVERSATION_SELECT)
            .eq("id", conversationId)
            .maybeSingle();
          rawConv = data;
        }

        if (!rawConv && contactId) {
          const { data } = await supabase
            .from("conversations")
            .select(CONVERSATION_SELECT)
            .eq("contact_id", contactId)
            .order("last_message_at", { ascending: false, nullsFirst: false })
            .limit(1)
            .maybeSingle();
          rawConv = data;
        }

        if (!rawConv && phone) {
          const last10 = phone.replace(/\D/g, "").slice(-10);
          if (last10.length >= 6) {
            const { data } = await supabase
              .from("conversations")
              .select("*, contact:contacts!inner(*, contact_tags(tags(*)))")
              .ilike("contacts.phone", `%${last10}%`)
              .order("last_message_at", { ascending: false, nullsFirst: false })
              .limit(1)
              .maybeSingle();
            rawConv = data;
          }
        }

        if (cancelled) return;

        if (rawConv) {
          const normalized = normalizeConversation(rawConv as never);
          setConversation(normalized);
          setContact(normalized.contact ?? null);
          setLoading(false);
          return;
        }

        // Fallback: load contact directly so Patient Details & Call Log still work
        if (contactId) {
          const { data: contactRow } = await supabase
            .from("contacts")
            .select("*")
            .eq("id", contactId)
            .maybeSingle();
          if (!cancelled && contactRow) {
            setContact(contactRow as Contact);
          }
        }
      } catch (err) {
        console.error("[QuickInboxModal] load error:", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, conversationId, contactId, phone]);

  const handleMessageEvent = useCallback(
    (event: { eventType: string; new: Message }) => {
      const incoming = event.new;
      if (!conversation || incoming.conversation_id !== conversation.id) return;
      if (event.eventType === "INSERT") {
        setMessages((prev) => {
          if (prev.some((m) => m.id === incoming.id)) return prev;
          const withoutOptimistic = prev.filter((m) => !m.id.startsWith("temp-"));
          return [...withoutOptimistic, incoming];
        });
      } else if (event.eventType === "UPDATE") {
        setMessages((prev) =>
          prev.map((m) => (m.id === incoming.id ? { ...m, ...incoming } : m)),
        );
      }
    },
    [conversation],
  );

  const handleConversationEvent = useCallback(
    (event: { eventType: string; new: Conversation }) => {
      if (event.eventType !== "UPDATE") return;
      const updated = event.new;
      setConversation((prev) =>
        prev && prev.id === updated.id ? { ...prev, ...updated } : prev,
      );
    },
    [],
  );

  useRealtime({
    channelName: `quick-inbox-${conversation?.id ?? "idle"}`,
    onMessageEvent: handleMessageEvent,
    onConversationEvent: handleConversationEvent,
    enabled: open && Boolean(conversation?.id),
  });

  const handleMessagesLoaded = useCallback((loaded: Message[]) => {
    setMessages(loaded);
  }, []);

  const handleNewMessage = useCallback((msg: Message) => {
    setMessages((prev) => {
      if (prev.some((m) => m.id === msg.id)) return prev;
      return [...prev, msg];
    });
  }, []);

  const handleUpdateMessage = useCallback(
    (id: string, updates: Partial<Message>) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === id ? { ...m, ...updates } : m)),
      );
    },
    [],
  );

  const handleStatusChange = useCallback(
    (convId: string, status: ConversationStatus) => {
      setConversation((prev) =>
        prev && prev.id === convId ? { ...prev, status } : prev,
      );
    },
    [],
  );

  const handleAssignChange = useCallback(
    (convId: string, assignedAgentId: string | null) => {
      setConversation((prev) =>
        prev && prev.id === convId
          ? { ...prev, assigned_agent_id: assignedAgentId ?? undefined }
          : prev,
      );
    },
    [],
  );

  const fullInboxHref = conversation?.id
    ? `/inbox?c=${encodeURIComponent(conversation.id)}`
    : contactId
      ? `/inbox?contactId=${encodeURIComponent(contactId)}`
      : "/inbox";

  const displayName = contact?.name || leadName || phone || "Patient Chat";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="flex h-[90dvh] max-h-[90dvh] w-[96vw] max-w-6xl sm:max-w-6xl flex-col gap-0 overflow-hidden p-0 border-border bg-background shadow-2xl"
      >
        {/* Top Modal Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <MessageSquare className="h-4 w-4 text-primary shrink-0" />
            <DialogTitle className="truncate text-sm font-semibold text-foreground">
              {displayName}
            </DialogTitle>
            {(contact?.phone || phone) && (
              <span className="hidden sm:inline text-xs text-muted-foreground">
                ({contact?.phone || phone})
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setContactPanelOpen((v) => !v)}
              className="h-7 px-2 text-xs gap-1 md:hidden cursor-pointer"
            >
              {contactPanelOpen ? (
                <>
                  <PanelRightClose className="h-3.5 w-3.5" /> Chat
                </>
              ) : (
                <>
                  <PanelRightOpen className="h-3.5 w-3.5" /> Details
                </>
              )}
            </Button>

            <a
              href={fullInboxHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              title="Open in new browser tab"
            >
              <ExternalLink className="h-3 w-3" />
              <span className="hidden sm:inline">New Tab</span>
            </a>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onOpenChange(false)}
              className="h-7 w-7 p-0 rounded-md text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
              aria-label="Close quick chat"
              title="Close (Esc)"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Body: Live Chat + Patient Details Sidebar */}
        {loading ? (
          <div className="flex flex-1 items-center justify-center">
            <div className="flex flex-col items-center gap-2 text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <span className="text-xs">Loading chat &amp; patient details...</span>
            </div>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 overflow-hidden">
            <div
              className={`min-w-0 flex-1 h-full ${
                contactPanelOpen ? "hidden md:flex" : "flex"
              }`}
            >
              <MessageThread
                conversation={conversation}
                contact={contact}
                messages={messages}
                onMessagesLoaded={handleMessagesLoaded}
                onNewMessage={handleNewMessage}
                onUpdateMessage={handleUpdateMessage}
                onStatusChange={handleStatusChange}
                onAssignChange={handleAssignChange}
                resyncToken={resyncToken}
                onRefresh={() => setResyncToken((n) => n + 1)}
                contactPanelOpen={contactPanelOpen}
                onToggleContactPanel={() => setContactPanelOpen((v) => !v)}
              />
            </div>

            {contactPanelOpen && (
              <div className="h-full w-full md:w-auto shrink-0 flex flex-col">
                <ContactSidebar
                  contact={contact}
                  onClose={() => setContactPanelOpen(false)}
                  onUpdateContact={(updated) => {
                    setContact(updated);
                    onContactUpdated?.(updated);
                  }}
                  onTagsUpdated={onTagsUpdated}
                />
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
