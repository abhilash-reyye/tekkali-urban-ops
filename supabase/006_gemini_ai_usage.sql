-- Phase AI: Usage logging and response caching for the Gemini Edge Function.
-- Safe to run once or multiple times (idempotent). Apply after 005_citizen_support.sql.
-- Never stores raw citizen phone numbers, emails, passwords, tokens, or image bytes.

begin;

create table if not exists public.ai_usage_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  user_role text not null check (user_role in ('citizen', 'field_worker', 'officer')),
  action text not null check (action in (
    'analyze_issue',
    'duplicate_check',
    'analyze_case',
    'worker_assist',
    'compare_photos',
    'analyze_hotspot'
  )),
  request_hash text not null,
  model text not null,
  cache_hit boolean not null default false,
  prompt_tokens integer not null default 0,
  output_tokens integer not null default 0,
  status text not null check (status in ('ok', 'error', 'rate_limited', 'cached')),
  error_code text,
  latency_ms integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists ai_usage_logs_user_created_idx
  on public.ai_usage_logs (user_id, created_at desc);

create index if not exists ai_usage_logs_created_idx
  on public.ai_usage_logs (created_at desc);

create table if not exists public.ai_analysis_cache (
  cache_key text primary key,
  action text not null,
  user_role text not null,
  response_json jsonb not null,
  model text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists ai_analysis_cache_expires_idx
  on public.ai_analysis_cache (expires_at);

alter table public.ai_usage_logs enable row level security;
alter table public.ai_analysis_cache enable row level security;

-- Only officers can view aggregated usage records (service_role bypasses RLS for Edge Function writes).
drop policy if exists ai_usage_officer_select on public.ai_usage_logs;
create policy ai_usage_officer_select on public.ai_usage_logs
  for select to authenticated
  using (public.is_officer());

-- No direct client access to cache rows; managed solely by the Edge Function via service_role.
drop policy if exists ai_cache_deny_clients on public.ai_analysis_cache;
create policy ai_cache_deny_clients on public.ai_analysis_cache
  for all to authenticated
  using (false)
  with check (false);

commit;
