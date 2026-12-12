-- Classic Mode stage 1 (config/classic-mode-decisions-2026-12-07.md): 24 ranks, entry gates instead of level
-- caps, time capsule charges. The per-brute recalculation (divisions, gates, waiting level-ups, launch charges)
-- runs as code_011_classic_progression in migrate.ts, since it needs the rules from classic.toml.
alter table brutes drop constraint brutes_rank_check;
alter table brutes add constraint brutes_rank_check check (rank between 0 and 23);

-- The rank's entry gate was reached at some point during this rank (a rewind never closes it again).
alter table brutes add column gate_open boolean not null default false;

alter table brutes add column capsule_charges smallint not null default 0 check (capsule_charges >= 0);
-- Double XP while the brute's level is below this (the level it last rewound from); null when no boost.
alter table brutes add column boost_until_level smallint;
-- The day whose rewind can still be undone. While set to today, level-ups wait. Cleared by the daily reset
-- (lazily, on the next read) or by entering a tournament.
alter table brutes add column capsule_hold_day date;
-- Safety net clock: a brute with no charge gets one when this is 14 days old. Reset by a title or that gift.
alter table brutes add column capsule_clock_at timestamptz not null default now();

-- One row per rewind: the undo snapshot, and the owner's path journal.
create table capsule_rewinds (
  id bigserial primary key,
  brute_id bigint not null references brutes on delete cascade,
  created_at timestamptz not null default now(),
  from_level_ups smallint not null,
  to_level_ups smallint not null,
  charges_spent smallint not null,
  -- the brute before the rewind: bits, gfx, xp, charges, boost_until_level
  before jsonb not null,
  -- the removed level_ups rows: idx, choice, options, xp_spent, created_at
  removed jsonb not null,
  undone_at timestamptz
);
create index capsule_rewinds_brute on capsule_rewinds (brute_id, id desc);
