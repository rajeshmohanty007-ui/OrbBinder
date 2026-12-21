-- OrbBinder backend schema: runs, feedback, rate_limits + atomic SQL helpers

create extension if not exists pgcrypto with schema extensions;

-- 1. Tables
create table if not exists public.runs (
    id uuid primary key default gen_random_uuid(),
    token_hash text not null,
    seed bigint not null,
    season int not null default 0,
    kills int not null default 0 check (kills >= 0),
    nickname text,
    status text not null default 'active' check (status in ('active', 'ended')),
    hidden boolean not null default false,
    created_at timestamptz not null default now(),
    last_kill_at timestamptz,
    ended_at timestamptz
);

create index if not exists runs_leaderboard_idx
    on public.runs (season, kills desc, ended_at asc)
    where status = 'ended' and hidden = false and kills > 0;

create table if not exists public.feedback (
    id uuid primary key default gen_random_uuid(),
    message text not null check (char_length(message) between 1 and 1000),
    ip_hash text not null,
    created_at timestamptz not null default now()
);

create index if not exists feedback_created_at_idx
    on public.feedback (created_at desc);

create table if not exists public.rate_limits (
    key text primary key,
    window_start timestamptz not null,
    count int not null check (count >= 0)
);

-- 2. Row Level Security (no public policies) & strict role privileges
alter table public.runs enable row level security;
alter table public.feedback enable row level security;
alter table public.rate_limits enable row level security;

revoke all on table public.runs from public, anon, authenticated;
revoke all on table public.feedback from public, anon, authenticated;
revoke all on table public.rate_limits from public, anon, authenticated;

grant select, insert, update, delete on table public.runs to service_role;
grant select, insert, update, delete on table public.feedback to service_role;
grant select, insert, update, delete on table public.rate_limits to service_role;

-- 3. Atomic fixed-window rate limiter
create or replace function public.check_rate_limit(
    p_key text,
    p_limit int,
    p_window_seconds int
)
returns table (
    allowed boolean,
    retry_after_seconds int
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
    v_now timestamptz := clock_timestamp();
    v_window interval := make_interval(secs => greatest(1, p_window_seconds));
    v_row public.rate_limits%rowtype;
begin
    if p_limit <= 0 then
        return query select false, greatest(1, p_window_seconds);
        return;
    end if;

    insert into public.rate_limits as rl (key, window_start, count)
    values (p_key, v_now, 1)
    on conflict (key) do update
    set
        window_start = case
            when rl.window_start + v_window <= v_now then v_now
            else rl.window_start
        end,
        count = case
            when rl.window_start + v_window <= v_now then 1
            else least(rl.count + 1, p_limit + 1)
        end
    returning * into v_row;

    if v_row.count <= p_limit then
        return query select true, 0;
    else
        return query select
            false,
            greatest(1, ceil(extract(epoch from (v_row.window_start + v_window - v_now)))::int);
    end if;
end;
$$;

-- 4. Atomic kill recording with row lock, idempotent retry, and cooldown check
create or replace function public.record_run_kill(
    p_run_id uuid,
    p_token_hash text,
    p_kill_number int,
    p_min_interval_seconds int
)
returns table (
    outcome text,
    kills int,
    retry_after_seconds int
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
    v_run public.runs%rowtype;
    v_now timestamptz := clock_timestamp();
    v_ref_time timestamptz;
    v_elapsed numeric;
begin
    select *
    into v_run
    from public.runs
    where id = p_run_id
    for update;

    if not found then
        return query select 'not_found'::text, 0, 0;
        return;
    end if;

    if v_run.token_hash <> p_token_hash then
        return query select 'invalid_token'::text, v_run.kills, 0;
        return;
    end if;

    if v_run.status <> 'active' then
        return query select 'ended'::text, v_run.kills, 0;
        return;
    end if;

    if p_kill_number = v_run.kills then
        return query select 'already_recorded'::text, v_run.kills, 0;
        return;
    end if;

    if p_kill_number <> v_run.kills + 1 then
        return query select 'invalid_kill_number'::text, v_run.kills, 0;
        return;
    end if;

    v_ref_time := coalesce(v_run.last_kill_at, v_run.created_at);
    v_elapsed := extract(epoch from (v_now - v_ref_time));
    if v_elapsed < p_min_interval_seconds then
        return query select
            'rate_limited'::text,
            v_run.kills,
            greatest(1, ceil(p_min_interval_seconds - v_elapsed)::int);
        return;
    end if;

    update public.runs
    set
        kills = v_run.kills + 1,
        last_kill_at = v_now
    where id = p_run_id;

    return query select 'recorded'::text, v_run.kills + 1, 0;
end;
$$;

-- 5. Atomic idempotent end-run transition (repeats return identical stored result)
create or replace function public.end_run_atomic(
    p_run_id uuid,
    p_token_hash text,
    p_nickname text
)
returns table (
    outcome text,
    run_id uuid,
    status text,
    nickname text,
    kills int,
    ended_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
    v_run public.runs%rowtype;
    v_now timestamptz := clock_timestamp();
begin
    select *
    into v_run
    from public.runs
    where id = p_run_id
    for update;

    if not found then
        return query select 'not_found'::text, null::uuid, null::text, null::text, 0, null::timestamptz;
        return;
    end if;

    if v_run.token_hash <> p_token_hash then
        return query select 'invalid_token'::text, null::uuid, null::text, null::text, 0, null::timestamptz;
        return;
    end if;

    if v_run.status = 'ended' then
        return query select 'ended'::text, v_run.id, v_run.status, v_run.nickname, v_run.kills, v_run.ended_at;
        return;
    end if;

    update public.runs
    set
        status = 'ended',
        nickname = p_nickname,
        ended_at = v_now
    where id = p_run_id
    returning * into v_run;

    return query select 'ended'::text, v_run.id, v_run.status, v_run.nickname, v_run.kills, v_run.ended_at;
end;
$$;

revoke all on function public.check_rate_limit(text, int, int) from public, anon, authenticated;
revoke all on function public.record_run_kill(uuid, text, int, int) from public, anon, authenticated;
revoke all on function public.end_run_atomic(uuid, text, text) from public, anon, authenticated;

grant execute on function public.check_rate_limit(text, int, int) to service_role;
grant execute on function public.record_run_kill(uuid, text, int, int) to service_role;
grant execute on function public.end_run_atomic(uuid, text, text) to service_role;
