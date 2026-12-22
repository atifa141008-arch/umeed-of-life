-- Service-only counters. No credentials, contact details or raw IPs are stored.
create schema if not exists vendor_signup_private;
revoke all on schema vendor_signup_private from public,anon,authenticated;
grant usage on schema vendor_signup_private to service_role;
create table vendor_signup_private.attempts(
  bucket text primary key, started timestamptz not null, hits int not null
);
alter table vendor_signup_private.attempts enable row level security;
revoke all on vendor_signup_private.attempts from public,anon,authenticated;
grant select,insert,update,delete on vendor_signup_private.attempts to service_role;

create function public.vendor_signup_allowed(p_bucket text) returns boolean
language plpgsql security invoker set search_path='' as $$
declare n int;
begin
  if p_bucket is null or p_bucket !~ '^[0-9a-f]{64}$' then return false; end if;
  delete from vendor_signup_private.attempts where started < now() - interval '1 hour';
  insert into vendor_signup_private.attempts as a values(p_bucket,now(),1)
    on conflict(bucket) do update set hits=least(a.hits+1,11)
    returning hits into n;
  return n<=10;
end $$;
revoke all on function public.vendor_signup_allowed(text) from public,anon,authenticated;
grant execute on function public.vendor_signup_allowed(text) to service_role;
notify pgrst,'reload schema';
