"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  CONVERSATION_SELECT,
  matchesContactFilters,
  mergeConversationsById,
  normalizeConversations,
  sortConversationsByLastMessage,
} from "@/lib/inbox/conversations";
import { cn } from "@/lib/utils";
import type { Conversation, ConversationStatus, Tag } from "@/types";
import { Search, ChevronDown, X, Loader2 } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";

interface ConversationListProps {
  activeConversationId: string | null;
  onSelect: (conversation: Conversation) => void;
  conversations: Conversation[];
  onConversationsLoaded: (conversations: Conversation[]) => void;
  /**
   * Increment to force the fetch effect below to refire. The parent
   * bumps this on realtime reconnect / tab visibility → visible so the
   * list catches up on any events sent while the WS was disconnected
   * or the tab was throttled. Optional so existing callers keep working.
   */
  resyncToken?: number;
}

// Only show a status dot for pending/closed threads — showing a bright
// primary dot on every "open" thread makes seen chats look unread.
const NON_OPEN_STATUS_DOT: Partial<Record<ConversationStatus, string>> = {
  pending: "bg-amber-500",
  closed: "bg-muted-foreground/50",
};



type InboxFilter = ConversationStatus | "all" | "unread";

// PostgREST / Supabase caps single unpaginated queries at 1,000 rows by default.
// Paginating in 500-row batches keeps initial Inbox load fast while allowing
// agents to load arbitrarily old conversations (8+ days, months, etc.).
const CONVERSATIONS_PAGE_SIZE = 500;

export function ConversationList({
  activeConversationId,
  onSelect,
  conversations,
  onConversationsLoaded,
  resyncToken = 0,
}: ConversationListProps) {
  const t = useTranslations("Inbox.conversationList");
  
  const FILTER_OPTIONS: { label: string; value: InboxFilter }[] = useMemo(() => [
    { label: t("filterAll"), value: "all" },
    { label: t("filterUnread"), value: "unread" },
    { label: t("filterOpen"), value: "open" },
    { label: t("filterPending"), value: "pending" },
    { label: t("filterClosed"), value: "closed" },
  ], [t]);

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const [remoteSearchResults, setRemoteSearchResults] = useState<Conversation[]>([]);
  const [searchingRemote, setSearchingRemote] = useState(false);
  // Contact-based filters (issue #272). Tags use OR logic (a conversation
  // matches if its contact carries any selected tag), consistent with
  // Broadcast audience filtering. Company is an exact match on the field.
  const [tags, setTags] = useState<Tag[]>([]);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [selectedCompany, setSelectedCompany] = useState<string | null>(null);

  // Keep the latest callback and loaded count in refs so the fetch effect
  // keeps stable deps while still preserving any older pages on resync.
  const onConversationsLoadedRef = useRef(onConversationsLoaded);
  const conversationsRef = useRef(conversations);
  const loadedRangeEndRef = useRef(CONVERSATIONS_PAGE_SIZE);
  const loadingMoreRef = useRef(false);
  const hasMoreRef = useRef(false);
  const scrollWrapperRef = useRef<HTMLDivElement | null>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    onConversationsLoadedRef.current = onConversationsLoaded;
    conversationsRef.current = conversations;
    hasMoreRef.current = hasMore;
  });

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;

    (async () => {
      const targetTotal = Math.max(CONVERSATIONS_PAGE_SIZE, loadedRangeEndRef.current);
      const collected: Conversation[] = [];
      let reachedEnd = false;

      for (let from = 0; from < targetTotal; from += CONVERSATIONS_PAGE_SIZE) {
        const to = Math.min(from + CONVERSATIONS_PAGE_SIZE, targetTotal) - 1;
        const { data, count, error } = await supabase
          .from("conversations")
          .select(
            CONVERSATION_SELECT,
            from === 0 ? { count: "exact" } : undefined,
          )
          .order("last_message_at", { ascending: false, nullsFirst: false })
          .range(from, to);

        if (cancelled) return;

        if (error) {
          console.error("Failed to fetch conversations:", {
            message: error.message,
            details: error.details,
            hint: error.hint,
            code: error.code,
          });
          setLoading(false);
          return;
        }

        if (from === 0 && typeof count === "number") {
          setTotalCount(count);
        }

        const batch = normalizeConversations(data ?? []);
        collected.push(...batch);

        if (batch.length < to - from + 1) {
          reachedEnd = true;
          break;
        }
      }

      onConversationsLoadedRef.current(mergeConversationsById([], collected));
      const moreAvailable = !reachedEnd && collected.length >= targetTotal;
      hasMoreRef.current = moreAvailable;
      setHasMore(moreAvailable);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
    // `resyncToken` is included so the parent can force a refetch when
    // the realtime channel reconnects or the tab regains focus — catches
    // up on any events sent while the WS was disconnected or throttled.
  }, [resyncToken]);

  const handleLoadMore = useCallback(async () => {
    if (loadingMoreRef.current || !hasMoreRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const supabase = createClient();
      const from = loadedRangeEndRef.current;
      const to = from + CONVERSATIONS_PAGE_SIZE - 1;
      const { data, error } = await supabase
        .from("conversations")
        .select(CONVERSATION_SELECT)
        .order("last_message_at", { ascending: false, nullsFirst: false })
        .range(from, to);

      if (error) {
        console.error("Failed to load older conversations:", error);
        return;
      }

      const batch = normalizeConversations(data ?? []);
      loadedRangeEndRef.current = from + batch.length;
      const moreAvailable = batch.length === CONVERSATIONS_PAGE_SIZE;
      hasMoreRef.current = moreAvailable;
      setHasMore(moreAvailable);
      if (batch.length > 0) {
        onConversationsLoadedRef.current(
          mergeConversationsById(conversationsRef.current, batch),
        );
      }
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, []);

  // Server-side search across ALL historical conversations so 8+ day old
  // leads always appear immediately when searched by name, phone, or message.
  useEffect(() => {
    const trimmed = search.trim();
    if (trimmed.length < 2) {
      setRemoteSearchResults([]);
      setSearchingRemote(false);
      return;
    }

    let cancelled = false;
    setSearchingRemote(true);

    const timer = setTimeout(async () => {
      try {
        const supabase = createClient();
        const escaped = trimmed.replace(/[%_,()]/g, " ").trim();
        const digits = trimmed.replace(/\D/g, "");
        if (!escaped && digits.length < 4) {
          if (!cancelled) {
            setRemoteSearchResults([]);
            setSearchingRemote(false);
          }
          return;
        }

        const contactFilters: string[] = [];
        if (escaped) {
          contactFilters.push(`name.ilike.%${escaped}%`, `phone.ilike.%${escaped}%`);
        }
        if (digits.length >= 4 && digits !== escaped) {
          contactFilters.push(`phone.ilike.%${digits}%`);
        }

        const [{ data: matchedContacts }, { data: msgMatches }] = await Promise.all([
          contactFilters.length > 0
            ? supabase
                .from("contacts")
                .select("id")
                .or(contactFilters.join(","))
                .limit(50)
            : Promise.resolve({ data: [] as { id: string }[] }),
          escaped
            ? supabase
                .from("conversations")
                .select(CONVERSATION_SELECT)
                .ilike("last_message_text", `%${escaped}%`)
                .order("last_message_at", { ascending: false, nullsFirst: false })
                .limit(30)
            : Promise.resolve({ data: [] }),
        ]);

        if (cancelled) return;

        const contactIds = (matchedContacts ?? []).map((c) => c.id);
        let byContactRows: unknown[] = [];
        if (contactIds.length > 0) {
          const { data: convsByContact } = await supabase
            .from("conversations")
            .select(CONVERSATION_SELECT)
            .in("contact_id", contactIds)
            .order("last_message_at", { ascending: false, nullsFirst: false })
            .limit(50);
          byContactRows = convsByContact ?? [];
        }

        if (cancelled) return;

        const combined = mergeConversationsById(
          normalizeConversations((msgMatches ?? []) as never[]),
          normalizeConversations(byContactRows as never[]),
        );
        setRemoteSearchResults(combined);
      } catch (err) {
        console.error("Failed to search older conversations:", err);
      } finally {
        if (!cancelled) setSearchingRemote(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [search]);

  // Tag definitions for the filter picker — loaded once so labels/colours
  // stay stable regardless of which conversations happen to be loaded.
  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    (async () => {
      const { data } = await supabase.from("tags").select("*").order("name");
      if (!cancelled && data) setTags(data as Tag[]);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Company options are derived from the loaded conversations — there's no
  // separate companies table, and only companies with a live conversation
  // are worth offering as an inbox filter.
  const companies = useMemo(() => {
    const set = new Set<string>();
    for (const c of conversations) {
      const co = c.contact?.company?.trim();
      if (co) set.add(co);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [conversations]);

  const tagsById = useMemo(() => {
    const m = new Map<string, Tag>();
    for (const t of tags) m.set(t.id, t);
    return m;
  }, [tags]);

  const filtered = useMemo(() => {
    const trimmedSearch = search.trim();
    let result =
      trimmedSearch.length >= 2 && remoteSearchResults.length > 0
        ? mergeConversationsById(conversations, remoteSearchResults)
        : conversations;

    if (filter === "unread") {
      result = result.filter((c) => c.unread_count > 0);
    } else if (filter !== "all") {
      result = result.filter((c) => c.status === filter);
    }

    // Contact-based filters (tags via OR logic, exact company match).
    if (selectedTagIds.length > 0 || selectedCompany !== null) {
      result = result.filter((c) =>
        matchesContactFilters(c, {
          tagIds: selectedTagIds,
          company: selectedCompany,
        })
      );
    }

    if (trimmedSearch) {
      const q = trimmedSearch.toLowerCase();
      const qDigits = trimmedSearch.replace(/\D/g, "");
      result = result.filter((c) => {
        const name = c.contact?.name?.toLowerCase() ?? "";
        const phone = c.contact?.phone?.toLowerCase() ?? "";
        const phoneDigits = qDigits.length >= 4 ? phone.replace(/\D/g, "") : "";
        const lastMsg = c.last_message_text?.toLowerCase() ?? "";
        return (
          name.includes(q) ||
          phone.includes(q) ||
          (qDigits.length >= 4 && phoneDigits.includes(qDigits)) ||
          lastMsg.includes(q)
        );
      });
    }

    // Keep active threads ordered newest-first; empty ghost threads
    // (null last_message_at, e.g. reaction-only conversations) stay at the bottom.
    return sortConversationsByLastMessage(result);
  }, [conversations, remoteSearchResults, filter, search, selectedTagIds, selectedCompany]);

  // Auto-load older conversations as the agent scrolls toward the bottom.
  useEffect(() => {
    if (loading || !hasMore || search.trim()) return;
    const wrapper = scrollWrapperRef.current;
    if (!wrapper) return;
    const viewport = wrapper.querySelector(
      '[data-slot="scroll-area-viewport"]',
    ) as HTMLElement | null;
    const sentinel = loadMoreSentinelRef.current;

    const maybeLoadMore = () => {
      if (!viewport || loadingMoreRef.current || !hasMoreRef.current) return;
      const remaining =
        viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
      if (remaining < 300) {
        void handleLoadMore();
      }
    };

    viewport?.addEventListener("scroll", maybeLoadMore, { passive: true });

    let observer: IntersectionObserver | null = null;
    if (sentinel && typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            void handleLoadMore();
          }
        },
        { root: viewport ?? null, rootMargin: "300px" },
      );
      observer.observe(sentinel);
    }

    return () => {
      viewport?.removeEventListener("scroll", maybeLoadMore);
      observer?.disconnect();
    };
  }, [loading, hasMore, search, filtered.length, handleLoadMore]);

  const toggleTag = useCallback((id: string) => {
    setSelectedTagIds((prev) =>
      prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]
    );
  }, []);

  const clearContactFilters = useCallback(() => {
    setSelectedTagIds([]);
    setSelectedCompany(null);
  }, []);

  const hasContactFilters = selectedTagIds.length > 0 || selectedCompany !== null;

  const handleSearchChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      setSearch(e.target.value);
    },
    []
  );

  const handleSelect = useCallback(
    (conv: Conversation) => {
      onSelect(conv);
    },
    [onSelect]
  );

  const activeFilter = FILTER_OPTIONS.find((o) => o.value === filter);

  return (
    // w-full on mobile so the list occupies the whole viewport when it's
    // the single pane showing; fixed 320px on desktop where it shares the
    // row with the thread + contact sidebar.
    <div className="flex h-full w-full flex-col border-r border-border bg-card lg:w-80">
      {/* Search + Filter */}
      <div className="space-y-2 border-b border-border p-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={handleSearchChange}
            placeholder={t("searchPlaceholder")}
            className="border-border bg-muted pl-9 text-sm text-foreground placeholder-muted-foreground focus:border-primary/50"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <DropdownMenu>
            <DropdownMenuTrigger className="inline-flex items-center justify-center h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground rounded-md hover:bg-muted">
                {activeFilter?.label ?? t("filterAll")}
                <ChevronDown className="h-3 w-3" />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              className="border-border bg-popover"
            >
              {FILTER_OPTIONS.map((opt) => (
                <DropdownMenuItem
                  key={opt.value}
                  onClick={() => setFilter(opt.value)}
                  className={cn(
                    "text-sm",
                    filter === opt.value
                      ? "text-primary"
                      : "text-popover-foreground"
                  )}
                >
                  {opt.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {tags.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger
                className={cn(
                  "inline-flex items-center justify-center h-7 gap-1 px-2 text-xs rounded-md hover:bg-muted",
                  selectedTagIds.length > 0
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {t("tags")}
                {selectedTagIds.length > 0 && (
                  <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                    {selectedTagIds.length}
                  </span>
                )}
                <ChevronDown className="h-3 w-3" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className="max-h-64 w-56 border-border bg-popover"
              >
                {tags.map((t) => (
                  <DropdownMenuCheckboxItem
                    key={t.id}
                    checked={selectedTagIds.includes(t.id)}
                    onCheckedChange={() => toggleTag(t.id)}
                    className="text-sm text-popover-foreground"
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: t.color }}
                      />
                      <span className="truncate">{t.name}</span>
                    </span>
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {companies.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger
                className={cn(
                  "inline-flex max-w-40 items-center justify-center h-7 gap-1 px-2 text-xs rounded-md hover:bg-muted",
                  selectedCompany
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <span className="truncate">{selectedCompany ?? t("company")}</span>
                <ChevronDown className="h-3 w-3 shrink-0" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className="max-h-64 w-56 border-border bg-popover"
              >
                <DropdownMenuItem
                  onClick={() => setSelectedCompany(null)}
                  className={cn(
                    "text-sm",
                    selectedCompany === null
                      ? "text-primary"
                      : "text-popover-foreground"
                  )}
                >
                  {t("allCompanies")}
                </DropdownMenuItem>
                {companies.map((co) => (
                  <DropdownMenuItem
                    key={co}
                    onClick={() => setSelectedCompany(co)}
                    className={cn(
                      "text-sm",
                      selectedCompany === co
                        ? "text-primary"
                        : "text-popover-foreground"
                    )}
                  >
                    <span className="truncate">{co}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {totalCount !== null && (
            <div className="ml-auto flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <span>
                {conversations.length.toLocaleString()}/{totalCount.toLocaleString()}
              </span>
              {hasMore && !search.trim() && (
                <button
                  type="button"
                  onClick={() => void handleLoadMore()}
                  disabled={loadingMore}
                  className="rounded bg-primary/10 px-1.5 py-0.5 font-medium text-primary hover:bg-primary/20 disabled:opacity-60"
                  title="Load older conversations"
                >
                  {loadingMore ? "..." : "+Older"}
                </button>
              )}
            </div>
          )}
        </div>

        {hasContactFilters && (
          <div className="flex flex-wrap items-center gap-1">
            {selectedTagIds.map((id) => {
              const tag = tagsById.get(id);
              return (
                <button
                  key={id}
                  onClick={() => toggleTag(id)}
                  className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-foreground hover:bg-muted/70"
                >
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: tag?.color ?? "var(--muted-foreground)" }}
                  />
                  <span className="max-w-24 truncate">{tag?.name ?? t("tags")}</span>
                  <X className="h-3 w-3" />
                </button>
              );
            })}
            {selectedCompany && (
              <button
                onClick={() => setSelectedCompany(null)}
                className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-foreground hover:bg-muted/70"
              >
                <span className="max-w-24 truncate">{selectedCompany}</span>
                <X className="h-3 w-3" />
              </button>
            )}
            <button
              onClick={clearContactFilters}
              className="px-1 text-[11px] text-muted-foreground hover:text-foreground"
            >
              {t("clearAll")}
            </button>
          </div>
        )}
      </div>

      {/* Conversation Items.
          `min-h-0` is load-bearing: a flex child defaults to
          min-height:auto, so without it this ScrollArea grows to fit
          every conversation instead of shrinking to the remaining
          space — the list then overflows and gets clipped by the
          parent's overflow-hidden with no scrollbar (issue #229). */}
      <div ref={scrollWrapperRef} className="flex min-h-0 flex-1 flex-col">
        <ScrollArea className="min-h-0 flex-1">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <p className="text-sm text-muted-foreground">
                {searchingRemote ? "Searching older chats..." : t("noConversations")}
              </p>
            </div>
          ) : (
            <div className="flex flex-col">
              {filtered.map((conv) => (
                <ConversationItem
                  key={conv.id}
                  conversation={conv}
                  isActive={conv.id === activeConversationId}
                  onSelect={handleSelect}
                  t={t}
                />
              ))}
              {hasMore && !search.trim() && (
                <div
                  ref={loadMoreSentinelRef}
                  className="flex items-center justify-center py-3 text-xs text-muted-foreground"
                >
                  {loadingMore ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Loading older chats...
                    </span>
                  ) : (
                    <span>Scroll for older chats...</span>
                  )}
                </div>
              )}
            </div>
          )}
        </ScrollArea>
      </div>

      {hasMore && !search.trim() && !loading && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border bg-card px-3 py-2">
          <span className="text-[11px] text-muted-foreground">
            {totalCount !== null
              ? `${conversations.length.toLocaleString()} / ${totalCount.toLocaleString()}`
              : `${conversations.length}+ loaded`}
          </span>
          <button
            type="button"
            onClick={handleLoadMore}
            disabled={loadingMore}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/20 disabled:opacity-60"
          >
            {loadingMore ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin" />
                Loading...
              </>
            ) : (
              "Load Older Chats (+500)"
            )}
          </button>
        </div>
      )}
    </div>
  );
}

interface ConversationItemProps {
  conversation: Conversation;
  isActive: boolean;
  onSelect: (conversation: Conversation) => void;
  t: ReturnType<typeof useTranslations>;
}

function ConversationItem({
  conversation,
  isActive,
  onSelect,
  t,
}: ConversationItemProps) {
  const contact = conversation.contact;
  const displayName = contact?.name || contact?.phone || t("unknown");
  const initials = displayName.charAt(0).toUpperCase();

  const handleClick = useCallback(() => {
    onSelect(conversation);
  }, [onSelect, conversation]);

  const timeAgo = conversation.last_message_at
    ? formatDistanceToNow(new Date(conversation.last_message_at), {
        addSuffix: false,
      })
    : "";

  const hasUnread = conversation.unread_count > 0;
  const nonOpenDot = NON_OPEN_STATUS_DOT[conversation.status];

  return (
    <button
      onClick={handleClick}
      className={cn(
        "flex w-full items-start gap-3 px-3 py-3 text-left transition-colors hover:bg-muted/50",
        hasUnread && !isActive && "bg-primary/[0.06] hover:bg-primary/[0.1]",
        isActive && "border-l-2 border-primary bg-muted/70"
      )}
    >
      {/* Avatar */}
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-medium text-foreground">
        {contact?.avatar_url ? (
          <img
            src={contact.avatar_url}
            alt={displayName}
            className="h-10 w-10 rounded-full object-cover"
          />
        ) : (
          initials
        )}
      </div>

      {/* Content */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span
            className={cn(
              "truncate text-sm",
              hasUnread
                ? "font-bold text-foreground"
                : "font-medium text-foreground/85"
            )}
          >
            {displayName}
          </span>
          <span
            className={cn(
              "shrink-0 text-[10px]",
              hasUnread ? "font-semibold text-primary" : "text-muted-foreground"
            )}
          >
            {timeAgo}
          </span>
        </div>
        <div className="mt-0.5 flex items-center justify-between gap-2">
          <p
            className={cn(
              "truncate text-xs",
              hasUnread
                ? "font-medium text-foreground"
                : "text-muted-foreground"
            )}
          >
            {conversation.last_message_text || t("noMessagesYet")}
          </p>
          <div className="flex shrink-0 items-center gap-1.5">
            {hasUnread && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-bold text-primary-foreground">
                {conversation.unread_count}
              </span>
            )}
            {nonOpenDot && (
              <span
                className={cn("h-2 w-2 rounded-full", nonOpenDot)}
                title={conversation.status}
              />
            )}
          </div>
        </div>
      </div>
    </button>
  );
}
