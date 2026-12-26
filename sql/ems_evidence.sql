-- Run once in the Supabase SQL Editor, before the new app code goes live.
begin;
-- ZSEnviro: files attached to legal deadlines, internal audits and corrective actions.
alter table public.ems_tasks add constraint ems_tasks_id_org_key unique (id, org_id);
alter table public.ems_actions add constraint ems_actions_id_facility_org_key unique (id, facility_id, org_id);

create table public.ems_evidence (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  facility_id uuid not null,
  task_id uuid,
  audit_id uuid,
  action_id uuid,
  path text not null unique,
  file_name text not null check (length(file_name) between 1 and 255),
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  uploaded_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  constraint one_parent check (num_nonnulls(task_id, audit_id, action_id) = 1),
  constraint path_in_own_folder check (starts_with(path, org_id::text || '/' || facility_id::text || '/')),
  foreign key (task_id, org_id) references public.ems_tasks (id, org_id) on delete cascade,
  foreign key (audit_id, facility_id, org_id) references public.ems_audits (id, facility_id, org_id) on delete cascade,
  foreign key (action_id, facility_id, org_id) references public.ems_actions (id, facility_id, org_id) on delete cascade
);
create index ems_evidence_facility_idx on public.ems_evidence (facility_id);
create index ems_evidence_task_idx on public.ems_evidence (task_id) where task_id is not null;
create index ems_evidence_audit_idx on public.ems_evidence (audit_id) where audit_id is not null;
create index ems_evidence_action_idx on public.ems_evidence (action_id) where action_id is not null;

-- a deadline must belong to the facility the file is filed under; the uploader is always the signed-in user
create function ems_private.check_evidence() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.task_id is not null and not exists (
    select 1 from public.ems_tasks t join public.ems_obligations o on o.id = t.obligation_id
    where t.id = new.task_id and o.facility_id = new.facility_id) then
    raise exception 'That deadline does not belong to this facility.';
  end if;
  new.uploaded_by := auth.uid();
  new.created_at := now();
  return new;
end $$;
revoke all on function ems_private.check_evidence() from public;
create trigger ems_evidence_check before insert on public.ems_evidence for each row execute function ems_private.check_evidence();
create trigger ems_log after insert or update or delete on public.ems_evidence for each row execute function ems_private.log_change();

alter table public.ems_evidence enable row level security;
revoke all on public.ems_evidence from anon, authenticated;
grant select, insert, delete on public.ems_evidence to authenticated;
create policy member_read on public.ems_evidence for select to authenticated using (public.is_org_member(org_id));
create policy member_add on public.ems_evidence for insert to authenticated
  with check (public.is_org_member(org_id, array['owner','admin','member']));
create policy admin_delete on public.ems_evidence for delete to authenticated
  using (public.is_org_member(org_id, array['owner','admin']));

-- separate private bucket, so verifiers invited for GHG data cannot read these files and viewers cannot upload
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ems-evidence', 'ems-evidence', false, 10485760,
  array['application/pdf','image/png','image/jpeg','image/webp','text/csv']);

create policy ems_evidence_read on storage.objects for select to authenticated using (
  bucket_id = 'ems-evidence' and (public.is_app_admin() or exists (
    select 1 from public.org_members m
    where m.user_id = (select auth.uid()) and m.org_id::text = (storage.foldername(objects.name))[1])));
create policy ems_evidence_add on storage.objects for insert to authenticated with check (
  bucket_id = 'ems-evidence' and exists (
    select 1 from public.org_members m
    where m.user_id = (select auth.uid()) and m.org_id::text = (storage.foldername(objects.name))[1]
      and m.role in ('owner','admin','member')));
-- owners and admins remove files; an uploader may also remove a file that was never recorded (failed upload)
create policy ems_evidence_remove on storage.objects for delete to authenticated using (
  bucket_id = 'ems-evidence' and (public.is_app_admin() or exists (
    select 1 from public.org_members m
    where m.user_id = (select auth.uid()) and m.org_id::text = (storage.foldername(objects.name))[1]
      and (m.role in ('owner','admin')
        or (m.role = 'member' and objects.owner_id = (select auth.uid())::text
            and not exists (select 1 from public.ems_evidence e where e.path = objects.name))))));
commit;
