-- Boss (config/classic-mode-decisions-2026-12-07.md, "Boss"): each brute has its own, kept until beaten.

create table bosses (
  id              bigserial primary key,
  brute_id        bigint not null references brutes on delete cascade,
  created_at      timestamptz not null default now(),
  base_level_ups  integer not null,   -- its level when made (the brute's level +25%, + the streak step)
  level_ups       integer not null,   -- now: drops every few straight losses, never below min_level_ups
  min_level_ups   integer not null,
  seed_id         integer not null check (seed_id between 1 and 2147483647),
  name            text not null,
  gfx             text not null,
  bits            text not null,      -- its choices at base level; a lower level uses the first level_ups of them
  losses          integer not null default 0,  -- the brute's losses (and draws) against it
  beaten_at       timestamptz
);
create unique index bosses_one_open on bosses (brute_id) where beaten_at is null;

alter table brutes add column boss_streak integer not null default 0; -- bosses beaten in a row without a loss
alter table brutes add column boss_day date;                           -- Paris day of boss_attempts
alter table brutes add column boss_attempts integer not null default 0;

alter table fights add column boss_id bigint references bosses on delete cascade;
alter table fights drop constraint fights_one_source;
alter table fights add constraint fights_one_source check (num_nonnulls(offer_id, tournament_id, boss_id) = 1);
