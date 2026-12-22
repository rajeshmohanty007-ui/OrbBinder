-- Schedule 3-day cleanup for stale rate_limits and abandoned active runs

create extension if not exists pg_cron;

create or replace function public.cleanup_stale_rows()
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
    delete from public.rate_limits
    where window_start < now() - interval '3 days';

    delete from public.runs
    where status = 'active'
      and coalesce(last_kill_at, created_at) < now() - interval '3 days';
end;
$$;

revoke all on function public.cleanup_stale_rows() from public, anon, authenticated;
grant execute on function public.cleanup_stale_rows() to service_role;

do $$
declare
    v_job_id bigint;
begin
    select jobid
    into v_job_id
    from cron.job
    where jobname = 'cleanup-stale-rows'
    limit 1;

    if v_job_id is not null then
        perform cron.unschedule(v_job_id);
    end if;

    perform cron.schedule(
        'cleanup-stale-rows',
        '0 3 */3 * *',
        'select public.cleanup_stale_rows();'
    );
end;
$$;
