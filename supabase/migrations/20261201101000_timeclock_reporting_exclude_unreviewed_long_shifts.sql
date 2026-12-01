-- Prevent anomalous multi-day punches from inflating reported employee hours.
-- Existing approved daily-cap/exclusion overrides retain their precedence.
-- Source: production function inspected December 1, 2026.
CREATE OR REPLACE FUNCTION private.timeclock_reported_employee_hours(p_school_id uuid, p_start_date date, p_end_date date, p_timezone text)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with days as (
    select generate_series(p_start_date, p_end_date, interval '1 day')::date as work_date
  ), employee_days as (
    select
      e.id as employee_id,
      d.work_date,
      coalesce(sum(
        case
          when te.id is null then 0::numeric
          else greatest(
            0,
            extract(epoch from (
              least(te.clock_out_at, ((d.work_date + 1)::timestamp at time zone p_timezone))
              - greatest(te.clock_in_at, (d.work_date::timestamp at time zone p_timezone))
            )) / 3600.0
          )::numeric
        end
      ), 0)::numeric as raw_hours
    from public.timeclock_employees e
    cross join days d
    left join public.timeclock_entries te
      on te.employee_id = e.id
     and te.school_id = p_school_id
     and te.clock_out_at is not null
     and te.clock_in_at < ((d.work_date + 1)::timestamp at time zone p_timezone)
     and te.clock_out_at > (d.work_date::timestamp at time zone p_timezone)
     and te.clock_out_at > te.clock_in_at
     -- Exclude unreviewed multi-day/long punches from general reported-hour metrics.
     -- Honor explicit historical daily-cap overrides approved by the school.
     and (
       extract(epoch from (te.clock_out_at - te.clock_in_at)) / 3600.0
         <= coalesce((select sett.long_shift_threshold_hours
                      from public.timeclock_school_settings sett
                      where sett.school_id = p_school_id), 16)
       or exists (
         select 1 from private.timeclock_reporting_overrides verified
         where verified.school_id = p_school_id
           and verified.employee_id = e.id
           and verified.active = true
           and verified.override_mode = 'daily_cap'
           and d.work_date between verified.start_date and verified.end_date
       )
     )
    where e.school_id = p_school_id
    group by e.id, d.work_date
  ), adjusted as (
    select
      ed.employee_id,
      ed.work_date,
      case
        when o.override_mode = 'exclude' then 0::numeric
        when o.override_mode = 'daily_cap' then least(ed.raw_hours, o.daily_cap_hours)
        else ed.raw_hours
      end as report_hours
    from employee_days ed
    left join lateral (
      select tro.override_mode, tro.daily_cap_hours
      from private.timeclock_reporting_overrides tro
      where tro.school_id = p_school_id
        and tro.employee_id = ed.employee_id
        and tro.active = true
        and ed.work_date between tro.start_date and tro.end_date
      order by case when tro.override_mode = 'exclude' then 0 else 1 end, tro.created_at desc
      limit 1
    ) o on true
  )
  select coalesce(round(sum(report_hours), 2), 0)
  from adjusted;
$function$

