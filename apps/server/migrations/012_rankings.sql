-- Rankings (config/classic-mode-decisions-2026-12-07.md, "Rankings"): one list per rank, rebuilt at fixed times.

-- When the brute reached its current rank (at the top rank: its current legend tier). Breaks ties in the lists.
-- Existing brutes: the migration time.
alter table brutes add column rank_reached_at timestamptz not null default now();

-- The owner's last training fight or tournament entry. Players inactive for 30 days drop out of the lists.
-- Existing accounts: their latest fight, else when they signed up.
alter table users add column last_active_at timestamptz not null default now();
update users u set last_active_at = coalesce(
  (select max(f.created_at) from fights f join brutes b on b.id = f.brute_id where b.owner_id = u.id), u.created_at);

-- The lists as of the last rebuild. Level and titles are kept as they were then, so the order always matches them.
create table rankings (
  brute_id bigint primary key references brutes on delete cascade,
  rank smallint not null,
  place integer not null,
  moved integer, -- places gained since the previous rebuild (negative: lost); null when new to this rank's list
  level_ups integer not null,
  rank_titles integer not null
);
create index rankings_rank_place on rankings (rank, place);

create table ranking_rebuilds (at timestamptz primary key default now());
