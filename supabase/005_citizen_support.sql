-- Apply after 004_role_access.sql. reports.upvotes is the historical baseline,
-- including the original submitter. New votes are distinct activity records.
begin;

create unique index if not exists activity_one_support_per_citizen
  on public.activity_log (report_id, actor_id)
  where action = 'Citizen supported report';

-- Invoker rights preserve reports_select (including private report visibility).
create or replace function public.validate_citizen_support()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null
     or new.actor_id is distinct from auth.uid()
     or new.actor_role is distinct from 'citizen'
     or public.current_user_role() is distinct from 'citizen' then
    raise exception 'Citizen sign-in required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.reports r
     where r.id = new.report_id
       and r.reported_by is distinct from auth.uid()
       and r.status not in ('verified_closed','rejected')
  ) then
    raise exception 'This report is not available for support' using errcode = '42501';
  end if;
  new.created_at := now();
  return new;
end;
$$;

drop trigger if exists validate_citizen_support on public.activity_log;
create trigger validate_citizen_support before insert on public.activity_log
  for each row when (new.action = 'Citizen supported report')
  execute function public.validate_citizen_support();

commit;
