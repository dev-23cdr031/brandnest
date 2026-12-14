-- Aggregation executes in PostgreSQL over the full filtered cohort, not a client-side sample.
create or replace function public.analytics_report(p_filters jsonb) returns jsonb
language sql stable security definer set search_path=public as $$
with s as materialized (
  select a.*, case when a.ended_at is not null or a.last_active_at<now()-interval '2 minutes' then 'offline' when a.status='idle' or a.last_active_at<now()-interval '60 seconds' then 'idle' else 'active' end as live_status
  from analytics_sessions a
  where a.started_at >= (p_filters->>'from')::timestamptz and a.started_at < (p_filters->>'to')::timestamptz
  and (coalesce(p_filters->>'device','')='' or a.device->>'category'=p_filters->>'device')
  and (coalesce(p_filters->>'browser','')='' or a.device->>'browser'=p_filters->>'browser')
  and (coalesce(p_filters->>'source','')='' or a.source=p_filters->>'source')
  and (coalesce(p_filters->>'path','')='' or exists(select 1 from analytics_page_views p where p.session_id=a.id and p.path=p_filters->>'path'))
  and (coalesce(p_filters->>'returning','')='' or a."returning"=(p_filters->>'returning')::boolean)
  and (coalesce(p_filters->>'authenticated','')='' or a.authenticated=(p_filters->>'authenticated')::boolean)
  and (coalesce(p_filters->>'converted','')='' or a.converted=(p_filters->>'converted')::boolean)
  and (coalesce(p_filters->>'engagement','')='' or case p_filters->>'engagement' when 'low' then a.score<25 when 'medium' then a.score between 25 and 59 when 'high' then a.score>=60 when 'potential' then a.score>=60 and not a.converted when 'converted' then a.converted else false end)
  and (coalesce(p_filters->>'search','')='' or a.visitor_id::text ilike '%'||(p_filters->>'search')||'%' or a.id::text ilike '%'||(p_filters->>'search')||'%' or a.current_page ilike '%'||(p_filters->>'search')||'%' or a.source ilike '%'||(p_filters->>'search')||'%')
  and (coalesce(p_filters->>'live','')<>'true' or (a.ended_at is null and a.last_active_at>=now()-interval '2 minutes'))
), e as materialized(select e.* from analytics_events e join s on s.id=e.session_id),
p as materialized(select p.* from analytics_page_views p join s on s.id=p.session_id),
c as materialized(select c.* from analytics_conversions c join s on s.id=c.session_id),
funnel_sessions as (
  select s.id, h.at as home, sv.at as services, sd.at as detail, ct.at as contact, cv.at as enquiry from s
  left join lateral(select min(entered_at) as at from p where session_id=s.id and path='/')h on true
  left join lateral(select min(entered_at) as at from p where session_id=s.id and path='/services' and entered_at>=h.at)sv on true
  left join lateral(select min(entered_at) as at from p where session_id=s.id and path like '/services/%' and entered_at>=sv.at)sd on true
  left join lateral(select min(entered_at) as at from p where session_id=s.id and path='/contact' and entered_at>=sd.at)ct on true
  left join lateral(select min(at) as at from e where session_id=s.id and type='conversion' and data->>'name'='contact_submitted' and data->>'confirmed'='true' and at>=ct.at)cv on true
), funnel_counts as (
  select 1 as ord,'Homepage' as step,count(home) as sessions from funnel_sessions union all
  select 2,'Services',count(services) from funnel_sessions union all
  select 3,'Service Details',count(detail) from funnel_sessions union all
  select 4,'Contact',count(contact) from funnel_sessions union all
  select 5,'Enquiry Submitted',count(enquiry) from funnel_sessions
), forms as (
  select coalesce(data->>'form','unknown') as form, session_id,
    bool_or(type='form_view') as viewed, bool_or(type='form_start') as started,
    count(*) filter(where type='form_attempt') as attempts,
    count(*) filter(where type='form_success' and data->>'confirmed'='true') as successes,
    count(*) filter(where type='form_error') as errors,
    extract(epoch from (max(at) filter(where type='form_success')-min(at) filter(where type='form_start'))) as seconds
  from e where type like 'form_%' group by 1,2
)
select jsonb_build_object(
'generated_at',now(),
'summary',(select jsonb_build_object(
  'visitors',count(distinct visitor_id),'sessions',count(*),'page_views',coalesce(sum(page_count),0),
  'active_visitors',count(distinct visitor_id) filter(where live_status='active'),
  'avg_duration',coalesce(avg(duration_seconds),0),'avg_engagement',coalesce(avg(active_seconds),0),
  'bounce_rate',coalesce(100.0*count(*) filter(where page_count<=1 and active_seconds<10 and not converted)/nullif(count(*),0),0),
  'engagement_rate',coalesce(100.0*count(*) filter(where page_count>1 or active_seconds>=10 or converted)/nullif(count(*),0),0),
  'conversions',count(*) filter(where converted),'conversion_rate',coalesce(100.0*count(*) filter(where converted)/nullif(count(*),0),0),
  'new_visitors',count(distinct visitor_id) filter(where not "returning"),'returning_visitors',count(distinct visitor_id) filter(where "returning"),
  'authenticated',null,'anonymous',null
) from s),
'series',coalesce((select jsonb_agg(r order by date) from (select (started_at at time zone 'UTC')::date as date,count(*) as sessions,count(distinct visitor_id) as visitors,count(*) filter(where converted) as conversions from s group by 1)r),'[]'),
'pages',coalesce((select jsonb_agg(r) from (select p.path,count(*) as views,avg(p.active_seconds) as avg_seconds,avg(p.max_scroll) as avg_scroll,count(*) filter(where p.path=s.current_page and s.live_status='offline') as exits,100.0*count(*) filter(where p.path=s.current_page and s.live_status='offline')/count(*) as exit_rate from p join s on s.id=p.session_id group by p.path order by views desc limit 100)r),'[]'),
'devices',coalesce((select jsonb_agg(r) from (select coalesce(device->>'category','Unknown') as category,coalesce(device->>'browser','Unknown') as browser,coalesce(device->>'os','Unknown') as os,count(*) as sessions from s group by 1,2,3 order by sessions desc limit 100)r),'[]'),
'sources',coalesce((select jsonb_agg(r) from (select source,count(*) as sessions,sum(active_seconds) as active_seconds,count(*) filter(where converted) as conversions from s group by source order by sessions desc limit 100)r),'[]'),
'scroll',coalesce((select jsonb_agg(r) from (
  select e.path,coalesce(data->>'section','Page') as section,(data->>'milestone')::integer as milestone,
    avg((data->>'depth')::numeric) as depth,count(distinct e.session_id) as reached,
    avg((data->>'visible_seconds')::numeric) as avg_seconds,avg((data->>'speed')::numeric) as speed,
    sum((data->>'scroll_seconds')::numeric) as scroll_seconds,
    100.0*(select count(distinct bottom.session_id) from e bottom join p viewed on viewed.id=bottom.page_id and viewed.session_id=bottom.session_id and viewed.path=bottom.path where bottom.path=e.path and bottom.type='scroll' and (bottom.data->>'depth')::numeric>=99)
      /nullif((select count(distinct views.session_id) from p views where views.path=e.path),0) as bottom_rate
  from e where type in ('scroll','section') group by 1,2,3 order by reached desc limit 100
)r),'[]'),
'clicks',coalesce((select jsonb_agg(r) from (
  select e.path,data->>'element' as element,data->>'kind' as kind,s.device->>'category' as category,
    round((data->>'x')::numeric*20)/20 as x,round((data->>'y')::numeric*40)/40 as y,count(*) as count
  from e join s on s.id=e.session_id where e.type='click' group by 1,2,3,4,5,6 order by count desc limit 500
)r),'[]'),
'forms',coalesce((select jsonb_agg(r) from (
  select form,count(*) filter(where viewed) as views,count(*) filter(where started) as starts,sum(attempts) as attempts,sum(successes) as successes,sum(errors) as errors,
    count(*) filter(where started and successes=0 and s.live_status='offline') as abandoned,avg(seconds) filter(where successes>0) as avg_seconds
  from forms join s on s.id=forms.session_id group by form order by starts desc limit 100
)r),'[]'),
'performance',coalesce((select jsonb_agg(r) from (
  select path,avg((data->>'load_ms')::numeric) as load_ms,avg((data->>'lcp')::numeric) as lcp,avg((data->>'inp')::numeric) as inp,avg((data->>'cls')::numeric) as cls,count(*) filter(where type='error') as errors,
  count(*) filter(where data ? 'lcp') as lcp_samples,count(*) filter(where data ? 'inp') as inp_samples
  from e where type in ('performance','error') group by path order by load_ms desc nulls last limit 100
)r),'[]'),
'conversions',coalesce((select jsonb_agg(r) from (select name,confirmed,count(*) as count from c group by name,confirmed order by count desc)r),'[]'),
'funnel',coalesce((select jsonb_agg(r order by ord) from (select ord,step,sessions,coalesce(100.0*sessions/nullif(first_value(sessions) over(order by ord),0),0) as rate,coalesce(100.0*(lag(sessions) over(order by ord)-sessions)/nullif(lag(sessions) over(order by ord),0),0) as drop_off from funnel_counts)r),'[]'),
'sessions',coalesce((select jsonb_agg(to_jsonb(r)-'live_status'-'token_hash'||jsonb_build_object('status',r.live_status)
  order by case when p_filters->>'sort'='pages' then r.page_count end desc nulls last,
    case when p_filters->>'sort'='engagement' then r.active_seconds end desc nulls last,
    case when p_filters->>'sort'='oldest' then r.started_at end asc nulls last,r.started_at desc,r.id) from (
  select * from s order by case when p_filters->>'sort'='pages' then page_count end desc nulls last,
    case when p_filters->>'sort'='engagement' then active_seconds end desc nulls last,
    case when p_filters->>'sort'='oldest' then started_at end asc nulls last,started_at desc,id
  limit 25 offset (greatest(1,coalesce((p_filters->>'page')::integer,1))-1)*25
)r),'[]'),
'total_sessions',(select count(*) from s),
'usage',jsonb_build_object('raw_events',(select count(*) from analytics_events),'sessions',(select count(*) from analytics_sessions),'visitors',(select count(*) from analytics_visitors),
  'storage_bytes',(select coalesce(sum(pg_total_relation_size(quote_ident(schemaname)||'.'||quote_ident(tablename))),0) from pg_tables where schemaname='public' and tablename like 'analytics_%'))
);
$$;
revoke all on function public.analytics_report(jsonb) from public,anon,authenticated;
grant execute on function public.analytics_report(jsonb) to service_role;
