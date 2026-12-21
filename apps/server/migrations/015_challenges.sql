-- Challenges and defences (config/classic-mode-decisions-2026-12-07.md, "Challenges").

-- A challenge: one player's brute against another's, started from a profile. No XP.
alter table fights add column challenge boolean not null default false;
alter table fights drop constraint fights_one_source;
alter table fights add constraint fights_one_source check (num_nonnulls(offer_id, tournament_id, boss_id) + challenge::int = 1);
-- The player's brute on team 1 (a challenge target, or a real player picked from the training list). It sees the
-- fight in its history, from its side, and gets nothing.
alter table fights add column defender_id bigint references brutes on delete set null;
create index fights_defender on fights (defender_id) where defender_id is not null;
update fights f set defender_id = o.source_brute_id from opponent_offers o where o.id = f.offer_id and o.source_brute_id is not null;
-- Challenges only: the winner credited on the "challenges won" board, when the fight counts for it.
alter table fights add column board_brute_id bigint references brutes on delete set null;
