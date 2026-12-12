-- Hall of Fame (config/classic-mode-decisions-2026-12-07.md, "Hall of Fame"): rebuilt with the rankings.
-- One row per brute per board it scores on. month '' is all time; 'YYYY-MM' is a monthly tab (wins, bosses beaten,
-- challenges won), kept once the month is over. Ties share a place (=3, =3, 5).
create table hall_of_fame (
  board     text not null,
  month     text not null default '',
  brute_id  bigint not null references brutes on delete cascade,
  value     double precision not null,
  place     integer not null,
  level_ups integer not null,   -- the brute's level at the rebuild: lower level first within a tie
  primary key (board, month, brute_id)
);
create index hall_of_fame_place on hall_of_fame (board, month, place);
