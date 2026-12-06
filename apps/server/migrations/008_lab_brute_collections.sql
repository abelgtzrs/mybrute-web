-- Bench collections: names the player files a save under; a save can be in any number of them.
-- group_name only exists on dev databases that ran the short-lived 008_lab_brute_groups; carry it over.
alter table lab_brutes add column if not exists group_name text;
alter table lab_brutes add column collections text[] not null default '{}';
update lab_brutes set collections = array[group_name] where group_name is not null;
alter table lab_brutes drop column group_name;
