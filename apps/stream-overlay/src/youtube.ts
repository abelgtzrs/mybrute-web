// Reads public information about your live stream from the YouTube Data API: chat, Super Chats,
// new members, viewers, likes and the subscriber count. It only needs an API key, not a login.
//
// Not included: the names of new subscribers. YouTube only gives those out after a full Google login.
import type { Store } from "./store.js";
import type { Alert, ChatMessage } from "./types.js";

const API = "https://www.googleapis.com/youtube/v3";
const STATS_EVERY_MS = 60_000;
const RETRY_MS = 30_000;

/** Accepts a video ID or any usual YouTube link. */
export function videoId(input: string): string | null {
  const m = input.trim().match(/^(?:.*(?:[?&]v=|youtu\.be\/|\/live\/|\/video\/|\/embed\/))?([\w-]{11})(?:[?&#/].*)?$/);
  return m ? m[1] : null;
}

// Only the parts of YouTube's reply that we use.
interface ChatItem {
  id: string;
  snippet: {
    type: string;
    displayMessage?: string;
    superChatDetails?: { amountDisplayString?: string; userComment?: string };
    superStickerDetails?: { amountDisplayString?: string };
    newSponsorDetails?: { memberLevelName?: string; isUpgrade?: boolean };
    memberMilestoneChatDetails?: { memberMonth?: number; userComment?: string };
    membershipGiftingDetails?: { giftMembershipsCount?: number };
    messageDeletedDetails?: { deletedMessageId?: string };
    messageRetractedDetails?: { retractedMessageId?: string };
    userBannedDetails?: { bannedUserDetails?: { channelId?: string } };
  };
  authorDetails?: { channelId: string; displayName: string; isChatOwner?: boolean; isChatModerator?: boolean; isChatSponsor?: boolean };
}

/** Sorts one batch from YouTube into chat lines, alerts and things a moderator removed. */
export function readChat(items: ChatItem[]) {
  const messages: ChatMessage[] = [];
  const alerts: Alert[] = [];
  const deletedIds = new Set<string>();
  const bannedAuthors = new Set<string>();

  for (const { id, snippet: s, authorDetails: a } of items) {
    const who = a?.displayName ?? "Someone";
    const say = (text: string) => {
      const role = a?.isChatOwner ? "owner" : a?.isChatModerator ? "mod" : a?.isChatSponsor ? "member" : "";
      if (text) messages.push({ id, authorId: a?.channelId ?? "", author: who, role, text: text.slice(0, 300) });
    };
    switch (s.type) {
      case "textMessageEvent":
        say(s.displayMessage ?? "");
        break;
      case "superChatEvent":
        alerts.push({ title: `${who} sent ${s.superChatDetails?.amountDisplayString ?? "a Super Chat"}!`, text: s.superChatDetails?.userComment ?? "" });
        say(s.superChatDetails?.userComment ?? "");
        break;
      case "superStickerEvent":
        alerts.push({ title: `${who} sent a Super Sticker!`, text: s.superStickerDetails?.amountDisplayString ?? "" });
        break;
      case "newSponsorEvent":
        alerts.push({ title: s.newSponsorDetails?.isUpgrade ? `${who} upgraded their membership!` : `${who} became a member!`, text: s.newSponsorDetails?.memberLevelName ?? "" });
        break;
      case "memberMilestoneChatEvent":
        alerts.push({ title: `${who}: member for ${s.memberMilestoneChatDetails?.memberMonth ?? "many"} months!`, text: s.memberMilestoneChatDetails?.userComment ?? "" });
        say(s.memberMilestoneChatDetails?.userComment ?? "");
        break;
      case "membershipGiftingEvent":
        alerts.push({ title: `${who} gifted ${s.membershipGiftingDetails?.giftMembershipsCount ?? "some"} memberships!`, text: "" });
        break;
      case "messageDeletedEvent":
        if (s.messageDeletedDetails?.deletedMessageId) deletedIds.add(s.messageDeletedDetails.deletedMessageId);
        break;
      case "messageRetractedEvent":
        if (s.messageRetractedDetails?.retractedMessageId) deletedIds.add(s.messageRetractedDetails.retractedMessageId);
        break;
      case "userBannedEvent":
        if (s.userBannedDetails?.bannedUserDetails?.channelId) bannedAuthors.add(s.userBannedDetails.bannedUserDetails.channelId);
        break;
    }
  }
  const removed = (m: ChatMessage) => deletedIds.has(m.id) || bannedAuthors.has(m.authorId);
  return { messages: messages.filter((m) => !removed(m)), alerts, removed };
}

class ApiError extends Error {
  constructor(message: string, readonly reason: string) { super(message); }
}

export class YouTube {
  private stopCurrent: (() => void) | null = null;

  constructor(private store: Store, private key: string, private pollSeconds: number, private fetcher: typeof fetch = fetch) {}

  /** Starts following a stream, replacing the previous one. An empty string just disconnects. */
  start(input: string) {
    this.stopCurrent?.();
    this.stopCurrent = null;
    this.store.chat = [];
    this.store.setYoutube({ status: "Not connected", viewers: null, likes: null, subscribers: null });
    if (!input) return;
    if (!this.key) return this.store.setYoutube({ status: "Add YOUTUBE_API_KEY to the .env file, then restart the overlay" });
    const video = videoId(input);
    if (!video) return this.store.setYoutube({ status: "That doesn't look like a YouTube link" });

    const stop = new AbortController();
    this.stopCurrent = () => stop.abort();
    this.store.setYoutube({ status: "Connecting..." });
    void this.follow(video, stop.signal);
  }

  private async get<T>(path: string, params: Record<string, string>, signal: AbortSignal): Promise<T> {
    const res = await this.fetcher(`${API}/${path}?${new URLSearchParams(params)}`, {
      headers: { "X-Goog-Api-Key": this.key }, // in a header, so the key can't end up in a logged address
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(body?.error?.message?.replace(/<[^>]+>/g, "") ?? `YouTube answered ${res.status}`, body?.error?.errors?.[0]?.reason ?? "");
    return body as T;
  }

  private async follow(video: string, signal: AbortSignal) {
    let chatId: string | null = null;
    let page = "";
    let nextStats = 0;
    let firstBatch = true;

    while (!signal.aborted) {
      let wait = this.pollSeconds * 1000;
      try {
        if (Date.now() >= nextStats) {
          chatId = await this.updateStats(video, signal);
          nextStats = Date.now() + STATS_EVERY_MS;
        }
        if (signal.aborted) return;
        if (!chatId) {
          this.store.setYoutube({ status: "Waiting for the stream (and its live chat) to start" });
          wait = STATS_EVERY_MS;
        } else {
          const reply: { items?: ChatItem[]; nextPageToken?: string; pollingIntervalMillis?: number; offlineAt?: string } = await this.get(
            "liveChat/messages",
            { part: "snippet,authorDetails", liveChatId: chatId, maxResults: "200", ...(page && { pageToken: page }) },
            signal,
          );
          if (signal.aborted) return;
          const { messages, alerts, removed } = readChat(reply.items ?? []);
          this.store.removeChat(removed);
          this.store.addChat(messages);
          // The first reply is the chat's history. Showing its alerts again after a restart would be confusing.
          if (!firstBatch) for (const a of alerts) this.store.alert(a);
          firstBatch = false;
          page = reply.nextPageToken ?? page;
          if (reply.offlineAt) return this.store.setYoutube({ status: "The stream has ended", viewers: null });
          this.store.setYoutube({ status: "Connected" });
          wait = Math.max(wait, reply.pollingIntervalMillis ?? 0);
        }
      } catch (e) {
        if (signal.aborted) return;
        const reason = e instanceof ApiError ? e.reason : "";
        if (reason === "liveChatEnded") return this.store.setYoutube({ status: "The stream has ended", viewers: null });
        this.store.setYoutube({ status: `Problem: ${e instanceof Error ? e.message : "unknown"}` });
        wait = reason === "quotaExceeded" ? 15 * 60_000 : RETRY_MS;
      }
      await new Promise<void>((done) => {
        const timer = setTimeout(finish, wait);
        function finish() { clearTimeout(timer); signal.removeEventListener("abort", finish); done(); }
        signal.addEventListener("abort", finish);
      });
    }
  }

  /** Viewers, likes and subscribers. Returns the chat's ID, or null when the stream isn't live. */
  private async updateStats(video: string, signal: AbortSignal): Promise<string | null> {
    type Video = { snippet: { channelId: string }; statistics?: { likeCount?: string }; liveStreamingDetails?: { concurrentViewers?: string; activeLiveChatId?: string } };
    const v = (await this.get<{ items?: Video[] }>("videos", { part: "snippet,statistics,liveStreamingDetails", id: video }, signal)).items?.[0];
    if (!v) throw new ApiError("YouTube can't find that video. Is it private?", "");
    type Channel = { statistics?: { subscriberCount?: string; hiddenSubscriberCount?: boolean } };
    const c = (await this.get<{ items?: Channel[] }>("channels", { part: "statistics", id: v.snippet.channelId }, signal)).items?.[0]?.statistics;
    if (signal.aborted) return null;
    const number = (n?: string) => (n === undefined ? null : Number(n));
    this.store.setYoutube({
      viewers: number(v.liveStreamingDetails?.concurrentViewers),
      likes: number(v.statistics?.likeCount),
      subscribers: c?.hiddenSubscriberCount ? null : number(c?.subscriberCount), // YouTube rounds this to 3 digits
    });
    return v.liveStreamingDetails?.activeLiveChatId ?? null;
  }
}
