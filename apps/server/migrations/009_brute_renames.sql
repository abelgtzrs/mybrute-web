-- How many times the owner has renamed this brute. Players get one; admins are not limited.
alter table brutes add column renames integer not null default 0 check (renames >= 0);
