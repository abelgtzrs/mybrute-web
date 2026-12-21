-- Training list (config/classic-mode-decisions-2026-12-07.md, "Training"): eight fixed slots by category
-- (real players, first choice, strong, elite), kept between visits; a fought slot refills with its category.

-- What the opponent is: 'real' (a snapshot of another player's brute), or an NPC type. A slot's category can differ
-- from its slot's usual one: no real brute in range gives 'random'; the elite cap gives 'strong'.
alter table opponent_offers add column category text not null default 'random'
  check (category in ('real', 'random', 'first_choice', 'strong', 'elite'));
-- Position in the list (0–7). Null on offers from before the list.
alter table opponent_offers add column slot smallint;
-- The brute's level-ups when the offer was made: a level-up makes the whole list stale. (level_ups is the opponent's.)
alter table opponent_offers add column brute_level_ups integer;
update opponent_offers set brute_level_ups = level_ups;
alter table opponent_offers alter column brute_level_ups set not null;
-- The real brute a 'real' offer was copied from, for the defender's history later.
alter table opponent_offers add column source_brute_id bigint references brutes on delete set null;
-- Lists open at the migration were the old eight-random kind: the new list starts fresh.
delete from opponent_offers where consumed_at is null;
