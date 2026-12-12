-- Weekly battle tower (config/classic-mode-decisions-2026-12-07.md, "Weekly battle tower").
-- A try stores only the brute's snapshot: every floor's fight is rebuilt from (week, rank, try, floor) when watched.

create table tower_tries (
  id          bigserial primary key,
  brute_id    bigint not null references brutes on delete cascade,
  week        date not null,      -- the Monday (Paris time) the week started
  rank        smallint not null,  -- the tower climbed: the brute's rank at its first try of the week
  try_no      smallint not null,  -- 1 to tries_per_week; try N uses the same floors for everyone at the rank
  snapshot    jsonb not null,
  floors      integer not null,   -- floors beaten
  fought      integer not null,   -- fights run: floors, plus the losing one unless the top was reached
  best_level  integer not null,   -- level of the highest floor beaten, 0 for none
  shown       integer not null default 0, -- floors the owner has watched; the try counts in standings once all are
  created_at  timestamptz not null default now(),
  unique (brute_id, week, try_no)
);
create index tower_tries_week_rank on tower_tries (week, rank);

create table tower_medals (
  week        date not null,
  rank        smallint not null,
  brute_id    bigint not null references brutes on delete cascade,
  medal       smallint not null check (medal between 1 and 3), -- 1 gold, 2 silver, 3 bronze
  best_level  integer not null,
  primary key (week, rank, brute_id)
);

create table tower_weeks_closed (week date primary key);
