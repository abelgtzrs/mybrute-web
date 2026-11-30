-- A brute that has won its rank's last title waits here until the player accepts the rank up.
alter table brutes add column rank_up_pending boolean not null default false;
