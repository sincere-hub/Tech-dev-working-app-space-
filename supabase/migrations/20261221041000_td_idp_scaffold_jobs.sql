begin;
create table if not exists public.td_idp_scaffold_jobs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null,
  idempotency_key uuid not null,
  slug text not null check (char_length(slug) between 3 and 48 and slug ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$'),
  template text not null check (template ~ '^[a-z][a-z0-9-]{1,47}@[0-9]{1,4}$'),
  request_fingerprint text not null check (request_fingerprint ~ '^[0-9a-f]{64}$'),
  request jsonb not null check (jsonb_typeof(request)='object'),
  status text not null check (status in ('creating','repository_created','registering','registered','creation_failed','registration_failed','unknown')),
  attempt_id uuid not null default gen_random_uuid(),
  provider_repository text check (provider_repository ~ '^https://github[.]com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$'),
  service_id text check (service_id ~ '^[A-Za-z0-9_-]{1,128}$'),
  error_code text check (error_code ~ '^[a-z][a-z0-9_-]{0,63}$'),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique(actor_id,idempotency_key)
);
create unique index if not exists td_idp_scaffold_reserved_slug on public.td_idp_scaffold_jobs(slug) where status<>'creation_failed';
create index if not exists td_idp_scaffold_actor_time on public.td_idp_scaffold_jobs(actor_id,created_at desc);
create table if not exists public.td_idp_scaffold_attempts (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references public.td_idp_scaffold_jobs(id),
  attempt_id uuid,
  actor_id uuid not null,
  slug text not null,
  template text,
  operation text not null check (operation in ('claim','retry','finish')),
  outcome text not null check (outcome ~ '^[a-z][a-z0-9_-]{0,63}$'),
  error_code text check (error_code ~ '^[a-z][a-z0-9_-]{0,63}$'),
  occurred_at timestamptz not null default clock_timestamp()
);
create index if not exists td_idp_scaffold_attempts_job_time on public.td_idp_scaffold_attempts(job_id,occurred_at desc);
alter table public.td_idp_scaffold_jobs enable row level security;
alter table public.td_idp_scaffold_attempts enable row level security;
revoke all on public.td_idp_scaffold_jobs,public.td_idp_scaffold_attempts from public,anon,authenticated,service_role;
grant select on public.td_idp_scaffold_jobs,public.td_idp_scaffold_attempts to service_role;

create or replace function public.td_idp_scaffold_claim(
  p_actor uuid,p_request_key uuid,p_slug text,p_template text,p_fingerprint text,p_request jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  j public.td_idp_scaffold_jobs%rowtype;
  meta jsonb;
begin
  if p_actor is null or p_request_key is null or p_slug is null or char_length(p_slug) not between 3 and 48
    or p_slug !~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$'
    or p_template is null or p_template !~ '^[a-z][a-z0-9-]{1,47}@[0-9]{1,4}$'
    or p_fingerprint is null or p_fingerprint !~ '^[0-9a-f]{64}$'
    or jsonb_typeof(p_request) is distinct from 'object' or pg_column_size(p_request)>8192 then
      raise exception 'Invalid scaffold request' using errcode='22023';
  end if;
  -- Whitelist recovery metadata. Never persist commands, headers or credentials.
  meta:=jsonb_strip_nulls(jsonb_build_object(
    'templateId',p_template,'slug',p_slug,
    'displayName',case when jsonb_typeof(p_request->'displayName')='string' then left(p_request->>'displayName',120) end,
    'description',case when jsonb_typeof(p_request->'description')='string' then left(p_request->>'description',1000) end,
    'ownerId',case when (p_request->>'ownerId')~'^[A-Fa-f0-9-]{36}$' then p_request->>'ownerId' end,
    'lifecycle',case when (p_request->>'lifecycle') in ('development','production','deprecated') then p_request->>'lifecycle' end,
    'org',case when (p_request->>'org')~'^[A-Za-z0-9][A-Za-z0-9-]{0,38}$' then p_request->>'org' end,
    'createRemoteRepo',case when jsonb_typeof(p_request->'createRemoteRepo')='boolean' then p_request->'createRemoteRepo' end,
    'remoteTemplate',case when (p_request->>'remoteTemplate')~'^[A-Za-z0-9_.-]{1,80}/[A-Za-z0-9_.-]{1,100}$' then p_request->>'remoteTemplate' end,
    'branch',case when (p_request->>'branch')~'^[A-Za-z0-9_][A-Za-z0-9._/-]{0,149}$' and strpos(p_request->>'branch','..')=0 then p_request->>'branch' end,
    'root',case when char_length(p_request->>'root')<=120 and (p_request->>'root')~'^[A-Za-z0-9_.-]+(/[A-Za-z0-9_.-]+)*$' and (p_request->>'root') !~ '(^|/)[.]{1,2}(/|$)' then p_request->>'root' end
  ));
  perform pg_advisory_xact_lock(hashtextextended('td:idp:key:'||p_actor::text||':'||p_request_key::text,0));
  select * into j from public.td_idp_scaffold_jobs where actor_id=p_actor and idempotency_key=p_request_key;
  if found then
    if j.request_fingerprint<>p_fingerprint or j.slug<>p_slug or j.template<>p_template or j.request<>meta then
      insert into public.td_idp_scaffold_attempts(job_id,attempt_id,actor_id,slug,template,operation,outcome)
        values(j.id,j.attempt_id,p_actor,p_slug,p_template,'claim','idempotency_mismatch');
      return jsonb_build_object('job',null,'claim','conflict','reason','idempotency_mismatch');
    end if;
    insert into public.td_idp_scaffold_attempts(job_id,attempt_id,actor_id,slug,template,operation,outcome)
      values(j.id,j.attempt_id,p_actor,p_slug,p_template,'claim','existing');
    return jsonb_build_object('job',to_jsonb(j),'claim','existing');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('td:idp:slug:'||p_slug,0));
  if exists(select 1 from public.td_idp_scaffold_jobs where slug=p_slug and status<>'creation_failed') then
    insert into public.td_idp_scaffold_attempts(actor_id,slug,template,operation,outcome)
      values(p_actor,p_slug,p_template,'claim','slug_reserved');
    return jsonb_build_object('job',null,'claim','conflict','reason','slug_reserved');
  end if;
  insert into public.td_idp_scaffold_jobs(actor_id,idempotency_key,slug,template,request_fingerprint,request,status)
    values(p_actor,p_request_key,p_slug,p_template,p_fingerprint,meta,'creating') returning * into j;
  insert into public.td_idp_scaffold_attempts(job_id,attempt_id,actor_id,slug,template,operation,outcome)
    values(j.id,j.attempt_id,p_actor,p_slug,p_template,'claim','new');
  return jsonb_build_object('job',to_jsonb(j),'claim','new');
end; $$;
create or replace function public.td_idp_scaffold_retry(p_actor uuid,p_job uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.td_idp_scaffold_jobs%rowtype;
begin
  if p_actor is null or p_job is null then
    return jsonb_build_object('job',null,'claim','conflict','reason','not_found');
  end if;
  select * into j from public.td_idp_scaffold_jobs where id=p_job and actor_id=p_actor for update;
  if not found then
    insert into public.td_idp_scaffold_attempts(actor_id,slug,operation,outcome)
      values(p_actor,'','retry','not_found');
    return jsonb_build_object('job',null,'claim','conflict','reason','not_found');
  end if;
  if j.status<>'registration_failed' or (j.provider_repository is null and j.service_id is null) then
    insert into public.td_idp_scaffold_attempts(job_id,attempt_id,actor_id,slug,template,operation,outcome)
      values(j.id,j.attempt_id,p_actor,j.slug,j.template,'retry','not_retryable');
    return jsonb_build_object('job',null,'claim','conflict','reason','not_retryable');
  end if;
  update public.td_idp_scaffold_jobs set status='registering',attempt_id=gen_random_uuid(),error_code=null,updated_at=clock_timestamp()
    where id=j.id returning * into j;
  insert into public.td_idp_scaffold_attempts(job_id,attempt_id,actor_id,slug,template,operation,outcome)
    values(j.id,j.attempt_id,p_actor,j.slug,j.template,'retry','registration_only');
  return jsonb_build_object('job',to_jsonb(j),'claim','retry');
end; $$;
create or replace function public.td_idp_scaffold_finish(
  p_actor uuid,p_job uuid,p_attempt uuid,p_status text,
  p_repository text default null,p_service_id text default null,p_error_code text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.td_idp_scaffold_jobs%rowtype; repo text; svc text;
begin
  select * into j from public.td_idp_scaffold_jobs where id=p_job and actor_id=p_actor for update;
  if not found or p_attempt is distinct from j.attempt_id then
    raise exception 'Scaffold attempt no longer owns this job' using errcode='22023';
  end if;
  if p_status is null or p_status not in ('repository_created','registered','creation_failed','registration_failed','unknown')
     or (p_repository is not null and (length(p_repository)>250 or p_repository !~ '^https://github[.]com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$'))
     or (p_service_id is not null and p_service_id !~ '^[A-Za-z0-9_-]{1,128}$')
     or (p_error_code is not null and p_error_code !~ '^[a-z][a-z0-9_-]{0,63}$')
     or (j.provider_repository is not null and p_repository is not null and j.provider_repository<>p_repository)
     or (j.service_id is not null and p_service_id is not null and j.service_id<>p_service_id) then
    raise exception 'Invalid scaffold result' using errcode='22023';
  end if;
  repo:=coalesce(j.provider_repository,p_repository);svc:=coalesce(j.service_id,p_service_id);
  if j.status=p_status and j.provider_repository is not distinct from repo and j.service_id is not distinct from svc
     and j.error_code is not distinct from p_error_code then
    insert into public.td_idp_scaffold_attempts(job_id,attempt_id,actor_id,slug,template,operation,outcome)
      values(j.id,j.attempt_id,p_actor,j.slug,j.template,'finish','existing');
    return to_jsonb(j);
  end if;
  if not (j.status='creating' or (j.status in ('repository_created','registering') and p_status in ('registered','registration_failed','unknown')))
     or (p_status='repository_created' and (repo is null or svc is not null))
     or (p_status='registered' and svc is null)
     or (p_status='creation_failed' and (repo is not null or svc is not null))
     or (p_status in ('repository_created','registered') and p_error_code is not null) then
    raise exception 'Invalid scaffold state transition' using errcode='22023';
  end if;
  update public.td_idp_scaffold_jobs
    set status=p_status,provider_repository=repo,service_id=svc,error_code=p_error_code,updated_at=clock_timestamp()
    where id=j.id returning * into j;
  insert into public.td_idp_scaffold_attempts(job_id,attempt_id,actor_id,slug,template,operation,outcome,error_code)
    values(j.id,j.attempt_id,p_actor,j.slug,j.template,'finish',p_status,p_error_code);
  return to_jsonb(j);
end; $$;
-- Pre-claim failures from an identified actor. Reject unexpected strings rather
-- than retaining raw request data in the audit table.
create or replace function public.td_idp_scaffold_rejected(p_actor uuid,p_slug text,p_template text,p_error text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if p_actor is null or p_error is null or p_error !~ '^[a-z][a-z0-9_-]{0,63}$' then return; end if;
  insert into public.td_idp_scaffold_attempts(actor_id,slug,template,operation,outcome,error_code)
    values(p_actor,
      case when char_length(p_slug) between 3 and 48 and p_slug ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$' then p_slug else '' end,
      case when p_template in ('static-site@1','node-api@1','node-worker@1','node-fullstack@1') then p_template end,
      'claim',case when p_error='idempotent_replay' then 'existing' else 'rejected' end,p_error);
end; $$;
revoke all on function public.td_idp_scaffold_rejected(uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.td_idp_scaffold_rejected(uuid,text,text,text) to service_role;
revoke all on function public.td_idp_scaffold_claim(uuid,uuid,text,text,text,jsonb) from public,anon,authenticated,service_role;
revoke all on function public.td_idp_scaffold_retry(uuid,uuid) from public,anon,authenticated,service_role;
revoke all on function public.td_idp_scaffold_finish(uuid,uuid,uuid,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.td_idp_scaffold_claim(uuid,uuid,text,text,text,jsonb) to service_role;
grant execute on function public.td_idp_scaffold_retry(uuid,uuid) to service_role;
grant execute on function public.td_idp_scaffold_finish(uuid,uuid,uuid,text,text,text,text) to service_role;
commit;
