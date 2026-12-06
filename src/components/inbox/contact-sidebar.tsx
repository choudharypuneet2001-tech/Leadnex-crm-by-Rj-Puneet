"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import type { Contact, Deal, ContactNote, Tag } from "@/types";
import {
  Phone,
  PhoneCall,
  Mail,
  Copy,
  Check,
  User,
  Tag as TagIcon,
  DollarSign,
  StickyNote,
  Plus,
  Megaphone,
  X,
  Loader2,
  Ban,
  Pencil,
  ChevronDown,
  XCircle,
  Clock,
  CheckCircle2,
  CalendarDays,
  AlertTriangle,
} from "lucide-react";
import {
  CALL_DISPOSITION_META,
  getRecommendedFollowupTime,
  isObsoleteCallLogTagName,
  type CallDisposition,
} from "@/lib/bookings/call-log-helpers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { isContactBlocked } from "@/lib/contacts/block-service";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { addContactTag, deleteContactTag } from "@/lib/contacts/tag-api";
import { toast } from "sonner";
import { format } from "date-fns";
import { useTranslations } from "next-intl";
import { contactHandle } from "@/lib/whatsapp/wa-identity";
import { formatTelUri } from "@/lib/whatsapp/phone-utils";

interface ContactSidebarProps {
  contact: Contact | null;
  onClose?: () => void;
  onUpdateContact?: (contact: Contact) => void;
  onTagsUpdated?: (contactId: string, tagIds: string[], allTags: Tag[]) => void;
}

export function ContactSidebar({
  contact,
  onClose,
  onUpdateContact,
  onTagsUpdated,
}: ContactSidebarProps) {
  const tSidebar = useTranslations("Inbox.sidebar");
  const tThread = useTranslations("Inbox.messageThread");

  const { accountId, profile, user } = useAuth();
  const currentAgentName = useMemo(() => {
    const raw =
      profile?.full_name ||
      (user?.user_metadata?.full_name as string | undefined) ||
      user?.email?.split("@")[0] ||
      "Staff";
    return raw.trim() || "Staff";
  }, [profile?.full_name, user?.user_metadata?.full_name, user?.email]);
  const [callLogOpen, setCallLogOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [notes, setNotes] = useState<ContactNote[]>([]);
  const [tags, setTags] = useState<(Tag & { contact_tag_id: string })[]>([]);
  const [allTags, setAllTags] = useState<Tag[]>([]);
  const [newNote, setNewNote] = useState("");
  const [addingNote, setAddingNote] = useState(false);

  // Edit patient name states
  const [nameModalOpen, setNameModalOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [savingName, setSavingName] = useState(false);

  // Block contact states
  const [blockDialogOpen, setBlockDialogOpen] = useState(false);
  const [unblockDialogOpen, setUnblockDialogOpen] = useState(false);
  const [blockReason, setBlockReason] = useState("");
  const [blockingLoading, setBlockingLoading] = useState(false);
  const [contactBlockedLocal, setContactBlockedLocal] = useState<boolean | null>(null);

  useEffect(() => {
    setContactBlockedLocal(null);
  }, [contact?.id]);

  const isBlocked = useMemo(() => {
    if (contactBlockedLocal !== null) return contactBlockedLocal;
    if (tags.some((t) => t.name.toLowerCase().includes("blocked"))) return true;
    return isContactBlocked(contact);
  }, [contactBlockedLocal, tags, contact]);

  const handleBlock = async () => {
    if (!contact?.id) return;
    try {
      setBlockingLoading(true);
      const res = await fetch(`/api/contacts/${contact.id}/block`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "block", reason: blockReason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to block contact");

      setContactBlockedLocal(true);
      setBlockDialogOpen(false);
      setBlockReason("");
      if (data.tag) {
        setTags((prev) => [...prev, { ...data.tag, contact_tag_id: data.tag.id }]);
      }
      toast.success("Patient ko block list mein daal diya gaya hai.");
    } catch (err: any) {
      toast.error(err.message || "Block karne mein dikkat aayi");
    } finally {
      setBlockingLoading(false);
    }
  };

  const handleUnblock = async () => {
    if (!contact?.id) return;
    try {
      setBlockingLoading(true);
      const res = await fetch(`/api/contacts/${contact.id}/block`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "unblock" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to unblock contact");

      setContactBlockedLocal(false);
      setUnblockDialogOpen(false);
      setTags((prev) => prev.filter((t) => !t.name.toLowerCase().includes("blocked")));
      toast.success("Patient ko block list se unblock kar diya gaya hai.");
    } catch (err: any) {
      toast.error(err.message || "Unblock karne mein dikkat aayi");
    } finally {
      setBlockingLoading(false);
    }
  };

  const fetchContactData = useCallback(async () => {
    if (!contact) return;

    const supabase = createClient();

    // Fetch deals, notes, tags, and all account tags in parallel
    const [dealsRes, notesRes, tagsRes, allTagsRes] = await Promise.all([
      supabase
        .from("deals")
        .select("*, stage:pipeline_stages(*)")
        .eq("contact_id", contact.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("contact_notes")
        .select("*")
        .eq("contact_id", contact.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("contact_tags")
        .select("id, tag_id, tags(*)")
        .eq("contact_id", contact.id),
      supabase
        .from("tags")
        .select("*")
        .order("name", { ascending: true }),
    ]);

    if (dealsRes.data) setDeals(dealsRes.data);
    if (notesRes.data) setNotes(notesRes.data);
    if (allTagsRes.data) setAllTags(allTagsRes.data);
    if (tagsRes.data) {
      const mapped = tagsRes.data
        .filter((ct: Record<string, unknown>) => ct.tags)
        .map((ct: Record<string, unknown>) => ({
          ...(ct.tags as Tag),
          contact_tag_id: ct.id as string,
        }));
      setTags(mapped);
    }
  }, [contact]);

  const handleToggleTag = useCallback(async (tag: Tag) => {
    if (!contact) return;

    const isAssigned = tags.some((t) => t.id === tag.id);

    // Instant optimistic update (0ms UI latency)
    const nextTags = isAssigned
      ? tags.filter((t) => t.id !== tag.id)
      : [...tags, { ...tag, contact_tag_id: tag.id }];
    setTags(nextTags);
    onTagsUpdated?.(
      contact.id,
      nextTags.map((t) => t.id),
      allTags,
    );

    try {
      if (isAssigned) {
        await deleteContactTag(contact.id, tag.id);
        toast.success(`Removed tag "${tag.name}"`);
      } else {
        await addContactTag(contact.id, tag.id);
        toast.success(`Assigned tag "${tag.name}"`);
      }
    } catch (err) {
      // Rollback optimistic update on error
      setTags(tags);
      onTagsUpdated?.(
        contact.id,
        tags.map((t) => t.id),
        allTags,
      );
      toast.error(err instanceof Error ? err.message : 'Failed to update tag');
    }
  }, [contact, tags, allTags, onTagsUpdated]);

  const handleLogCallDisposition = useCallback(
    async (disposition: CallDisposition) => {
      if (!contact) return;
      setCallLogOpen(false);
      const agent = currentAgentName;
      const followupRec = getRecommendedFollowupTime();
      const dispMeta = CALL_DISPOSITION_META[disposition];
      const agentTagName = `Call By ${agent}`;
      const followupTagName =
        disposition === "not_connected" || disposition === "callback"
          ? `Follow-up: ${followupRec}`
          : null;

      // 0ms optimistic tag assignment
      const filteredPrev = tags.filter(
        (t) =>
          !isObsoleteCallLogTagName(
            t.name,
            agentTagName,
            dispMeta.tagName,
            followupTagName,
          ),
      );

      const ensureOptimisticTag = (name: string, color: string): Tag & { contact_tag_id: string } => {
        const existing = allTags.find((t) => t.name.toLowerCase() === name.toLowerCase());
        if (existing) return { ...existing, contact_tag_id: existing.id };
        const tempId = `temp-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
        return {
          id: tempId,
          user_id: user?.id || "",
          name,
          color,
          created_at: new Date().toISOString(),
          contact_tag_id: tempId,
        };
      };

      const optimisticAdded = [
        ensureOptimisticTag(agentTagName, "#8b5cf6"),
        ensureOptimisticTag(dispMeta.tagName, dispMeta.color),
      ];
      if (followupTagName) {
        optimisticAdded.push(ensureOptimisticTag(followupTagName, "#0284c7"));
      }

      const nextTags = [...filteredPrev];
      for (const candidate of optimisticAdded) {
        if (!nextTags.some((t) => t.name.toLowerCase() === candidate.name.toLowerCase())) {
          nextTags.push(candidate);
        }
      }
      setTags(nextTags);

      if (disposition === "confirmed") {
        toast.success(`Call Confirmed by ${agent}! Tags auto-assigned.`);
      } else if (disposition === "not_connected" || disposition === "callback") {
        toast.info(`${dispMeta.tagName} logged by ${agent}. Follow-up: ${followupRec}`);
      } else {
        toast.success(`${dispMeta.tagName} logged by ${agent}`);
      }

      try {
        const res = await fetch("/api/bookings/call-log", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contactId: contact.id,
            disposition,
            agentName: agent,
            followupRec,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || "Call status save karne me error aayi");
        }
        const serverAllTags = (Array.isArray(data.allTags) ? data.allTags : allTags) as Tag[];
        const serverIds = (Array.isArray(data.contactTagIds) ? data.contactTagIds : []) as string[];
        if (Array.isArray(data.allTags)) {
          setAllTags(serverAllTags);
        }
        if (serverIds.length > 0) {
          const reconciled = serverIds
            .map((id) => serverAllTags.find((t) => t.id === id))
            .filter((t): t is Tag => Boolean(t))
            .map((t) => ({ ...t, contact_tag_id: t.id }));
          setTags(reconciled);
          onTagsUpdated?.(contact.id, serverIds, serverAllTags);
        }
      } catch (err) {
        console.error("[ContactSidebar] call-log error:", err);
        toast.error(err instanceof Error ? err.message : "Call status save karne me error aayi");
        void fetchContactData();
      }
    },
    [contact, currentAgentName, tags, allTags, user?.id, onTagsUpdated, fetchContactData],
  );

  // Load on contact change. setContactData/setTags run inside async
  // Supabase callbacks, not synchronously in the effect body.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchContactData();
  }, [fetchContactData]);

  const handleCopyPhone = useCallback(async () => {
    // Copies whatever the row displays — a BSUID-only contact has no
    // phone number to copy, but its @username still identifies them.
    const handle = contact ? contactHandle(contact) : '';
    if (!handle) return;
    await navigator.clipboard.writeText(handle);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    // Dep is the whole `contact` object (not `contact?.phone`) so the
    // React Compiler's inference agrees with the manual dep list —
    // fixes the `preserve-manual-memoization` lint error.
  }, [contact]);

  const handleAddNote = useCallback(async () => {
    if (!contact || !newNote.trim()) return;
    if (!accountId) return;
    setAddingNote(true);

    const supabase = createClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const user = session?.user;
    const trimmedNote = newNote.trim();

    try {
      const { data, error } = await supabase
        .from("contact_notes")
        .insert({
          contact_id: contact.id,
          account_id: accountId,
          user_id: user?.id,
          note_text: trimmedNote,
        })
        .select()
        .single();

      if (!error && data) {
        setNotes((prev) => [data, ...prev]);
        setNewNote("");

        // Two-way sync: Also update any matching booking for this patient in bookings table
        try {
          const cleanPhone = (contact.phone || '').replace(/\D/g, '');
          const last10 = cleanPhone.length >= 10 ? cleanPhone.slice(-10) : cleanPhone;

          let bQuery = supabase
            .from('bookings')
            .select('id, notes')
            .eq('account_id', accountId);

          if (contact.id && last10) {
            bQuery = bQuery.or(`contact_id.eq.${contact.id},phone.ilike.%${last10}%`);
          } else if (contact.id) {
            bQuery = bQuery.eq('contact_id', contact.id);
          } else if (last10) {
            bQuery = bQuery.ilike('phone', `%${last10}%`);
          }

          const { data: matchedBookings } = await bQuery
            .order('created_at', { ascending: false })
            .limit(1);

          if (matchedBookings && matchedBookings[0]) {
            const target = matchedBookings[0];
            const existingNotes = target.notes ? target.notes.trim() : '';
            const timestamp = format(new Date(), 'dd MMM, HH:mm');
            const noteEntry = `[${timestamp}]: ${trimmedNote}`;
            const updatedNotes = existingNotes ? `${existingNotes}\n${noteEntry}` : noteEntry;

            await supabase
              .from('bookings')
              .update({
                notes: updatedNotes,
                updated_at: new Date().toISOString(),
              })
              .eq('id', target.id);
          }
        } catch (syncErr) {
          console.warn('[contact-sidebar] sync note to booking notice:', syncErr);
        }

        toast.success("Note added & synced to Bookings!");
      } else if (error) {
        toast.error("Note save nahi ho saka");
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to add note");
    } finally {
      setAddingNote(false);
    }
  }, [contact, newNote, accountId]);

  const handleSavePatientName = async () => {
    if (!contact?.id) return;
    const clean = nameDraft.trim();
    if (!clean) {
      toast.error("Patient name empty nahi ho sakta");
      return;
    }
    setSavingName(true);
    try {
      const supabase = createClient();
      // 1. Update contacts table
      const { error: cErr } = await supabase
        .from("contacts")
        .update({
          name: clean,
          updated_at: new Date().toISOString(),
        })
        .eq("id", contact.id);

      if (cErr) throw cErr;

      // 2. Also update bookings table for this contact so names match everywhere
      try {
        await supabase
          .from("bookings")
          .update({
            patient_name: clean,
            updated_at: new Date().toISOString(),
          })
          .eq("contact_id", contact.id);
      } catch (bErr) {
        console.warn("[contact-sidebar] sync booking name notice:", bErr);
      }

      const updatedContact = { ...contact, name: clean };
      onUpdateContact?.(updatedContact);
      setNameModalOpen(false);
      toast.success("Patient name successfully update ho gaya!");
    } catch (err: any) {
      toast.error(err?.message || "Name update karne mein error aayi");
    } finally {
      setSavingName(false);
    }
  };

  if (!contact) {
    return (
      <div className="flex h-full w-72 flex-col border-l border-border bg-card">
        {onClose && (
          <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-border bg-muted/30 shrink-0">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              Patient Details
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClose}
              className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground hover:bg-muted rounded-md cursor-pointer"
              title="Close details (Full width chat)"
              aria-label="Close sidebar"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        )}
        <div className="flex flex-1 items-center justify-center p-4">
          <p className="text-sm text-muted-foreground">{tThread("selectConversation")}</p>
        </div>
      </div>
    );
  }

  const displayName = contact.name || contactHandle(contact);
  const initials = displayName.charAt(0).toUpperCase();

  return (
    <div className="flex h-full w-72 flex-col border-l border-border bg-card min-h-0 overflow-hidden">
      {/* Sidebar Top Header with Close Button */}
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-border bg-muted/30 shrink-0">
        <span className="text-xs font-semibold text-foreground flex items-center gap-1.5 uppercase tracking-wider">
          <User className="h-3.5 w-3.5 text-primary" />
          Patient Details
        </span>
        {onClose && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground hover:bg-muted rounded-md cursor-pointer transition-colors"
            title="Close details (Full width chat)"
            aria-label="Close sidebar"
          >
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto min-h-0">
        <div className="p-4">
          {/* Contact Info */}
          <div className="flex flex-col items-center text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted text-lg font-semibold text-foreground">
              {contact.avatar_url ? (
                <img
                  src={contact.avatar_url}
                  alt={displayName}
                  className="h-16 w-16 rounded-full object-cover"
                />
              ) : (
                initials
              )}
            </div>
            <div className="mt-3 flex items-center justify-center gap-1.5 group">
              <h3 className="text-sm font-semibold text-foreground truncate max-w-[190px]">
                {displayName}
              </h3>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setNameDraft(contact.name || "");
                  setNameModalOpen(true);
                }}
                className="h-6 w-6 p-0 text-muted-foreground hover:text-primary rounded-full hover:bg-muted cursor-pointer transition-colors"
                title="Edit patient name"
                aria-label="Edit patient name"
              >
                <Pencil className="h-3 w-3" />
              </Button>
            </div>
            {contact.company && (
              <p className="text-xs text-muted-foreground">{contact.company}</p>
            )}
          </div>

          {/* Phone */}
          <div className="mt-4 space-y-2">
            <div className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted">
              <Phone className="h-4 w-4 text-muted-foreground" />
              <span className="flex-1 text-left truncate">
                {contactHandle(contact)}
              </span>
              {contact.phone && (
                <a
                  href={formatTelUri(contact.phone)}
                  onClick={(e) => e.stopPropagation()}
                  title="Call contact"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-600 hover:text-white transition-all font-sans font-semibold text-xs shadow-2xs cursor-pointer border border-emerald-500/20"
                >
                  <Phone className="size-2.5 fill-current" />
                  <span>Call</span>
                </a>
              )}
              <button
                type="button"
                onClick={handleCopyPhone}
                title="Copy phone"
                className="p-1 hover:text-foreground cursor-pointer"
              >
                {copied ? (
                  <Check className="h-3 w-3 text-primary" />
                ) : (
                  <Copy className="h-3 w-3 text-muted-foreground" />
                )}
              </button>
            </div>

            {contact.email && (
              <div className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground">
                <Mail className="h-4 w-4 text-muted-foreground" />
                <span className="truncate">{contact.email}</span>
              </div>
            )}
          </div>

          {/* Block Status & Action */}
          <div className="mt-3 w-full">
            {isBlocked ? (
              <div className="p-2.5 rounded-lg border border-rose-200 bg-rose-50/80 dark:border-rose-900/60 dark:bg-rose-950/40 text-center space-y-2">
                <Badge variant="destructive" className="bg-rose-600 gap-1 text-[11px] px-2 py-0.5">
                  <Ban className="h-3 w-3" /> Blocked Contact
                </Badge>
                <p className="text-[11px] text-rose-700 dark:text-rose-300">
                  Yeh contact blocked hai. Inka koi naya WhatsApp message nahi aayega.
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setUnblockDialogOpen(true)}
                  disabled={blockingLoading}
                  className="w-full text-xs h-7 border-rose-300 bg-white dark:bg-rose-900 text-rose-700 dark:text-rose-200 hover:bg-rose-100 font-semibold"
                >
                  Unblock Patient
                </Button>
              </div>
            ) : (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setBlockDialogOpen(true)}
                disabled={blockingLoading}
                className="w-full text-xs h-8 gap-1.5 border-rose-200 text-rose-700 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400 font-medium"
              >
                <Ban className="h-3.5 w-3.5 text-rose-500" />
                Block Patient (ब्लॉक करें)
              </Button>
            )}
          </div>

          {/* Meta Ad Referral */}
          {(contact.ad_name || contact.ad_id) && (
            <div className="mt-3 rounded-lg border border-blue-500/25 bg-blue-500/5 p-2.5 text-left space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                <Megaphone className="h-3 w-3 shrink-0" />
                <span>Meta Ad Referral</span>
              </div>
              {contact.ad_name && (
                <div className="text-xs font-semibold text-foreground line-clamp-2" title={contact.ad_name}>
                  {contact.ad_name}
                </div>
              )}
              {contact.ad_id && (
                <div className="text-[10px] font-mono text-muted-foreground flex items-center justify-between">
                  <span>ID: {contact.ad_id}</span>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(contact.ad_id || '');
                    }}
                    className="hover:text-foreground cursor-pointer"
                    title="Copy Ad ID"
                  >
                    <Copy className="size-2.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Divider */}
          <div className="my-4 border-t border-border" />

          {/* Quick Call Log (Auto-assigns Call By Agent + Status + Follow-up Tags) */}
          <div className="mb-4">
            <div className="flex items-center justify-between px-1 mb-2">
              <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                <PhoneCall className="h-3 w-3 text-primary" />
                Call Log
              </div>
              <span className="text-[10px] text-muted-foreground truncate max-w-[115px]">
                By {currentAgentName}
              </span>
            </div>
            <Popover open={callLogOpen} onOpenChange={setCallLogOpen}>
              <PopoverTrigger className="flex w-full items-center justify-between rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium text-foreground shadow-2xs transition-colors hover:bg-muted cursor-pointer">
                <span className="flex items-center gap-2">
                  <PhoneCall className="h-3.5 w-3.5 text-primary" />
                  <span>Log Call Status (टैग लगाएं)</span>
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
              </PopoverTrigger>
              <PopoverContent align="end" className="w-64 p-1.5 shadow-lg">
                <div className="px-2 py-1 text-[11px] font-bold text-muted-foreground uppercase tracking-wider flex items-center justify-between border-b border-border pb-1.5 mb-1">
                  <span>Agent Call Action</span>
                  <span className="text-[10px] text-primary font-normal truncate max-w-[110px]">
                    By {currentAgentName}
                  </span>
                </div>
                <div className="space-y-0.5">
                  <button
                    type="button"
                    onClick={() => void handleLogCallDisposition("not_connected")}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    <XCircle className="h-3.5 w-3.5 text-rose-600 shrink-0" />
                    <div className="flex flex-col">
                      <span className="font-semibold">{CALL_DISPOSITION_META.not_connected.title}</span>
                      <span className="text-[10px] text-muted-foreground">{CALL_DISPOSITION_META.not_connected.subtitle}</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleLogCallDisposition("callback")}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-amber-700 hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-950/40 cursor-pointer"
                  >
                    <Clock className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                    <div className="flex flex-col">
                      <span className="font-semibold">{CALL_DISPOSITION_META.callback.title}</span>
                      <span className="text-[10px] text-muted-foreground">{CALL_DISPOSITION_META.callback.subtitle}</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleLogCallDisposition("confirmed")}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/40 cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                    <div className="flex flex-col">
                      <span className="font-semibold">{CALL_DISPOSITION_META.confirmed.title}</span>
                      <span className="text-[10px] text-muted-foreground">{CALL_DISPOSITION_META.confirmed.subtitle}</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleLogCallDisposition("reschedule")}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-sky-700 hover:bg-sky-50 dark:text-sky-300 dark:hover:bg-sky-950/40 cursor-pointer"
                  >
                    <CalendarDays className="h-3.5 w-3.5 text-sky-600 shrink-0" />
                    <div className="flex flex-col">
                      <span className="font-semibold">{CALL_DISPOSITION_META.reschedule.title}</span>
                      <span className="text-[10px] text-muted-foreground">{CALL_DISPOSITION_META.reschedule.subtitle}</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleLogCallDisposition("not_interested")}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <AlertTriangle className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                    <div className="flex flex-col">
                      <span className="font-semibold">{CALL_DISPOSITION_META.not_interested.title}</span>
                      <span className="text-[10px] text-muted-foreground">{CALL_DISPOSITION_META.not_interested.subtitle}</span>
                    </div>
                  </button>
                </div>
              </PopoverContent>
            </Popover>
          </div>

          {/* Tags */}
          <div>
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                <TagIcon className="h-3 w-3" />
                {tSidebar("tags")}
              </div>
              <Popover>
                <PopoverTrigger
                  className="h-6 px-1.5 text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 cursor-pointer rounded hover:bg-muted transition-colors"
                  title="Manage tags"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span className="text-[11px]">Add</span>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-56 p-0 shadow-lg">
                  <div className="px-3 py-2 border-b border-border">
                    <span className="text-xs font-semibold text-foreground">
                      Assign Tags
                    </span>
                  </div>
                  {allTags.length === 0 ? (
                    <p className="px-3 py-4 text-xs text-muted-foreground text-center">
                      No tags created yet.
                    </p>
                  ) : (
                    <div className="max-h-56 overflow-y-auto p-1 space-y-0.5">
                      {allTags.map((tag) => {
                        const isSelected = tags.some((t) => t.id === tag.id);
                        return (
                          <button
                            key={tag.id}
                            type="button"
                            onClick={() => handleToggleTag(tag)}
                            className={cn(
                              "flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors text-left cursor-pointer",
                              isSelected ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                            )}
                          >
                            <span className="flex items-center gap-2 truncate">
                              <span
                                className="h-2 w-2 rounded-full shrink-0"
                                style={{ backgroundColor: tag.color }}
                              />
                              <span className="truncate">{tag.name}</span>
                            </span>
                            {isSelected && <Check className="h-3.5 w-3.5 text-primary shrink-0 ml-1" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </PopoverContent>
              </Popover>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {tags.length === 0 ? (
                <p className="px-1 text-xs text-muted-foreground">{tSidebar("noTags")}</p>
              ) : (
                tags.map((tag) => (
                  <span
                    key={tag.contact_tag_id || tag.id}
                    className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium group"
                    style={{
                      backgroundColor: `${tag.color}20`,
                      color: tag.color,
                    }}
                  >
                    <span>{tag.name}</span>
                    <button
                      type="button"
                      onClick={() => handleToggleTag(tag)}
                      className="opacity-50 hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/10 rounded-full p-0.5 transition-opacity cursor-pointer"
                      title={`Remove tag ${tag.name}`}
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </span>
                ))
              )}
            </div>
          </div>

          {/* Divider */}
          <div className="my-4 border-t border-border" />

          {/* Active Deals */}
          <div>
            <div className="flex items-center gap-2 px-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <DollarSign className="h-3 w-3" />
              {tSidebar("deals")}
            </div>
            <div className="mt-2 space-y-2">
              {deals.length === 0 ? (
                <p className="px-1 text-xs text-muted-foreground">{tSidebar("noDeals")}</p>
              ) : (
                deals.map((deal) => (
                  <div
                    key={deal.id}
                    className="rounded-lg bg-muted px-3 py-2"
                  >
                    <p className="text-sm font-medium text-foreground">
                      {deal.title}
                    </p>
                    <div className="mt-1 flex items-center justify-between text-xs text-muted-foreground">
                      <span>
                        {deal.currency ?? "$"}
                        {deal.value.toLocaleString()}
                      </span>
                      {deal.stage && (
                        <span
                          className="rounded-full px-1.5 py-0.5 text-[10px]"
                          style={{
                            backgroundColor: `${deal.stage.color}20`,
                            color: deal.stage.color,
                          }}
                        >
                          {deal.stage.name}
                        </span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Divider */}
          <div className="my-4 border-t border-border" />

          {/* Notes */}
          <div>
            <div className="flex items-center gap-2 px-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <StickyNote className="h-3 w-3" />
              {tSidebar("notes")}
            </div>
            <div className="mt-2">
              <div className="flex gap-2">
                <textarea
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  placeholder={tSidebar("addNotePlaceholder")}
                  rows={2}
                  className="flex-1 resize-none rounded-lg border border-border bg-muted px-3 py-2 text-xs text-foreground placeholder-muted-foreground outline-none focus:border-primary/50"
                />
                <Button
                  size="sm"
                  className="h-auto bg-primary px-2 hover:bg-primary/90"
                  onClick={handleAddNote}
                  disabled={!newNote.trim() || addingNote}
                >
                  <Plus className="h-3 w-3" />
                </Button>
              </div>

              <div className="mt-2 space-y-2">
                {notes.map((note) => (
                  <div
                    key={note.id}
                    className="rounded-lg bg-muted px-3 py-2"
                  >
                    <p className="whitespace-pre-wrap text-xs text-muted-foreground">
                      {note.note_text}
                    </p>
                    <p className="mt-1 text-[10px] text-muted-foreground">
                      {format(new Date(note.created_at), "MMM d, yyyy HH:mm")}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Edit Patient Name Dialog */}
      <Dialog open={nameModalOpen} onOpenChange={setNameModalOpen}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle className="text-lg flex items-center gap-2">
              <User className="h-5 w-5 text-primary" />
              Edit Patient Name
            </DialogTitle>
            <DialogDescription>
              Patient ka sahi naam enter karein jo chat aur bookings mein update ho sake:
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <label className="text-xs font-semibold text-foreground uppercase tracking-wider">
                Full Name
              </label>
              <Input
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                placeholder="e.g. सुनीता शर्मा"
                className="text-sm"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSavePatientName();
                  }
                }}
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setNameModalOpen(false)}
              disabled={savingName}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleSavePatientName}
              disabled={savingName || !nameDraft.trim()}
              className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold"
            >
              {savingName ? "Saving..." : "Save Name"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Block Confirmation Dialog */}
      <Dialog open={blockDialogOpen} onOpenChange={setBlockDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-rose-600">
              <Ban className="h-5 w-5" />
              Patient ko Block karein?
            </DialogTitle>
            <DialogDescription>
              Kya aap sach mein <strong>{displayName}</strong> ko block list mein daalna chahte hain?
              <br />
              Block hone ke baad <strong>inka koi bhi naya WhatsApp message CRM mein nahi aayega</strong> aur AI bot ka response bhi band ho jayega.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-2">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Block karne ki wajah (Optional):
            </label>
            <Textarea
              rows={2}
              placeholder="e.g. Faltu messages bhej rahe hain, spam, abusive..."
              value={blockReason}
              onChange={(e) => setBlockReason(e.target.value)}
              className="text-xs"
            />
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setBlockDialogOpen(false)}
              disabled={blockingLoading}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={handleBlock}
              disabled={blockingLoading}
              className="bg-rose-600 hover:bg-rose-700 text-white font-semibold gap-1.5"
            >
              <Ban className="h-4 w-4" />
              {blockingLoading ? "Blocking..." : "Confirm Block (ब्लॉक करें)"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Unblock Confirmation Dialog */}
      <Dialog open={unblockDialogOpen} onOpenChange={setUnblockDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-900 dark:text-white">
              <Check className="h-5 w-5 text-emerald-600" />
              Patient ko Unblock karein?
            </DialogTitle>
            <DialogDescription>
              Kya aap <strong>{displayName}</strong> ko block list se hatana chahte hain? Unblock karne ke baad inke aage aane wale WhatsApp messages normal tareeqe se receive hone shuru ho jayenge.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setUnblockDialogOpen(false)}
              disabled={blockingLoading}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleUnblock}
              disabled={blockingLoading}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold gap-1.5"
            >
              <Check className="h-4 w-4" />
              {blockingLoading ? "Unblocking..." : "Confirm Unblock (अनब्लॉक करें)"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
