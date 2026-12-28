-- Temporary test member for checking online status. The setup code is set separately and never committed.
alter table public.members drop constraint members_id_check;
alter table public.members add constraint members_id_check check (id in ('siaansh','atiksh','sunny','ryan','mahilan','test'));
insert into public.members (id,name,nickname,display_name) values ('test','Test','tester','Test');
