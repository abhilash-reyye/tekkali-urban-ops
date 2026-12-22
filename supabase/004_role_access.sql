-- Apply after 002_phase11_rls_and_storage.sql. Preserve officer and service administration.
begin;
alter policy profiles_update_own_name_phone on public.profiles
  with check (id = auth.uid() and role = public.current_user_role());

alter policy reports_insert on public.reports to authenticated
  with check (
    public.is_officer() or (
      reported_by = auth.uid() and not is_demonstration
      and assigned_worker is null and assigned_worker_name is null
      and due_at is null and closed_at is null and rejection_reason is null
      and citizen_rating is null and priority_score = 0 and upvotes = 1
      and ((public.current_user_role() = 'citizen' and status = 'reported')
        or (public.current_user_role() = 'field_worker' and status = 'under_review'))
    )
  );

alter policy inspections_insert on public.inspections to authenticated
  with check (public.is_officer() or (public.current_user_role() = 'field_worker' and worker_id = auth.uid()));
alter policy land_verifications_insert on public.land_verifications to authenticated
  with check (public.is_officer() or (public.current_user_role() = 'field_worker' and worker_id = auth.uid()));

-- RLS selects the rows. Restrict the fields editable on those rows too.
create or replace function public.guard_case_updates() returns trigger
language plpgsql set search_path = public as $$
declare
  allowed text[];
begin
  if auth.uid() is null or public.is_officer() then return new; end if;
  if tg_table_name = 'work_orders' then
    if public.current_user_role() = 'field_worker' and old.worker_id = auth.uid() then
      allowed := array['status','notes','blocked_reason','updated_at'];
    end if;
  elsif public.current_user_role() = 'field_worker' and old.assigned_worker = auth.uid()
    and old.status in ('assigned','in_progress','reopened')
    and new.status in ('in_progress','work_completed') then
    allowed := array['location','status','updated_at'];
  elsif public.current_user_role() = 'citizen' and old.reported_by = auth.uid()
    and old.status = 'verified_closed' and new.status in ('verified_closed','reopened') then
    allowed := array['location','status','citizen_rating','updated_at'];
  end if;
  if allowed is null or (to_jsonb(new) - allowed) is distinct from (to_jsonb(old) - allowed) then
    raise exception 'This account cannot make that change' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_case_updates on public.reports;
create trigger guard_case_updates before update on public.reports
  for each row execute function public.guard_case_updates();
drop trigger if exists guard_order_updates on public.work_orders;
create trigger guard_order_updates before update on public.work_orders
  for each row execute function public.guard_case_updates();
commit;
