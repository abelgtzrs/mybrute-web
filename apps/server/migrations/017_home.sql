-- Home (config/classic-mode-decisions-2026-12-07.md, "Home"): brute slots, the feed, news, the brute picker's order.

-- The highest rank any of the account's brutes has reached. Slots unlock at ranks 4, 8, 12, 16 and 20, once each:
-- deleting the brute that got there keeps the slot. Existing accounts: their best brute's rank now.
alter table users add column best_rank smallint not null default 0;
update users u set best_rank = coalesce((select max(rank) from brutes b where b.owner_id = u.id), 0);

-- What the player has seen: the Mine tab counts feed entries after feed_seen_at; news after news_seen_at is marked new.
alter table users add column feed_seen_at timestamptz not null default now();
alter table users add column news_seen_at timestamptz not null default now();

-- The brute picker's order, set by dragging. Null: creation order.
alter table brutes add column sort_order integer;

-- Feed entries, kept a week. user_id is whose Mine tab it's on; null puts it on Everyone. data holds what the line
-- says (names as they were then), so it reads the same after renames.
create table feed_events (
  id         bigserial primary key,
  created_at timestamptz not null default now(),
  user_id    bigint references users on delete cascade,
  brute_id   bigint references brutes on delete cascade,
  kind       text not null,
  data       jsonb not null default '{}'
);
create index feed_events_user on feed_events (user_id, created_at desc);
create index feed_events_everyone on feed_events (created_at desc) where user_id is null;

-- News posts, written in the admin panel.
create table news (
  id         bigserial primary key,
  created_at timestamptz not null default now(),
  author_id  bigint references users on delete set null,
  title      text not null,
  body       text not null
);

-- Hall of Fame months whose winners were announced (once each, at the first rebuild after the month ends).
create table hof_months_closed (month text primary key, at timestamptz not null default now());
