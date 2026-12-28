-- Allow every signed-in group member to view active stories and their media.
-- Story creation/deletion ownership checks remain unchanged.

drop policy if exists "Members can view active stories" on public.member_stories;
create policy "Members can view active stories"
on public.member_stories for select to authenticated
using (created_at > now() - interval '24 hours');

drop policy if exists "Members can view story photos" on public.member_story_photos;
create policy "Members can view story photos"
on public.member_story_photos for select to authenticated
using (exists (
  select 1 from public.member_stories s
  where s.id = member_story_photos.story_id
    and s.created_at > now() - interval '24 hours'
));

drop policy if exists "Members can view member media" on storage.objects;
create policy "Members can view member media"
on storage.objects for select to authenticated
using (bucket_id = 'member-media');
