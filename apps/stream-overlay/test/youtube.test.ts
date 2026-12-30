import { expect, it } from "vitest";
import { Store } from "../src/store.js";
import { YouTube, videoId } from "../src/youtube.js";

const ID = "dQw4w9WgXcQ";

it("finds the video ID in the usual kinds of link", () => {
  for (const link of [ID, `https://www.youtube.com/watch?v=${ID}&t=5`, `https://www.youtube.com/watch?app=desktop&v=${ID}`, `https://youtu.be/${ID}?si=abc`, `https://youtube.com/live/${ID}`, `https://studio.youtube.com/video/${ID}/livestreaming`]) expect(videoId(link), link).toBe(ID);
  expect(videoId("https://youtube.com/@somebody")).toBeNull();
});

const author = { channelId: "c1", displayName: "Misty" };
const chat = (id: string, text: string) => ({ id, snippet: { type: "textMessageEvent", displayMessage: text }, authorDetails: author });
const superChat = (id: string) => ({ id, snippet: { type: "superChatEvent", superChatDetails: { amountDisplayString: "$5.00", userComment: "gg" } }, authorDetails: author });

/** A pretend YouTube that hands out the given chat replies one after another. */
function fakeYouTube(replies: object[]) {
  const calls: { url: string; key: string }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push({ url, key: (init.headers as Record<string, string>)["X-Goog-Api-Key"] });
    if (url.includes("/videos?")) return Response.json({ items: [{ snippet: { channelId: "me" }, statistics: { likeCount: "7" }, liveStreamingDetails: { concurrentViewers: "12", activeLiveChatId: "chat" } }] });
    if (url.includes("/channels?")) return Response.json({ items: [{ statistics: { subscriberCount: "150" } }] });
    return Response.json(replies.shift() ?? { items: [], offlineAt: "now" });
  }) as unknown as typeof fetch;
  return { fetcher, calls };
}

it("shows chat and numbers, alerts only for new events, and removes deleted messages", async () => {
  const store = new Store();
  const alerts: string[] = [];
  store.subscribe((event, json) => { if (event === "alert") alerts.push(JSON.parse(json).title); });
  const { fetcher, calls } = fakeYouTube([
    { items: [chat("1", "hello"), chat("2", "rude"), superChat("old")], nextPageToken: "p2" },
    { items: [superChat("new"), { id: "3", snippet: { type: "messageDeletedEvent", messageDeletedDetails: { deletedMessageId: "2" } } }] },
  ]);
  new YouTube(store, "secret", 0.01, fetcher).start(ID);
  await expect.poll(() => store.youtube.status).toBe("The stream has ended");
  expect(alerts).toEqual(["Misty sent $5.00!"]);
  expect(store.chat.map((m) => m.text)).toEqual(["hello", "gg", "gg"]);
  expect(store.view().goal.current).toBe(150);
  expect(store.youtube.likes).toBe(7);
  expect(calls.every((c) => c.key === "secret" && !c.url.includes("secret"))).toBe(true);
  expect(calls.some((c) => c.url.includes("pageToken=p2"))).toBe(true);
});

it("explains what's wrong", async () => {
  const store = new Store();
  new YouTube(store, "", 10).start(ID);
  expect(store.youtube.status).toContain("YOUTUBE_API_KEY");
  const refuse = (async () => Response.json({ error: { message: "API key not valid", errors: [{ reason: "badRequest" }] } }, { status: 400 })) as unknown as typeof fetch;
  const yt = new YouTube(store, "wrong", 10, refuse);
  yt.start(ID);
  await expect.poll(() => store.youtube.status).toBe("Problem: API key not valid");
  yt.start("");
  expect(store.youtube.status).toBe("Not connected");
});
