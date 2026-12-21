-- A profile has one dashboard role. Keep a read-only copy of the old mapping
-- for rollback and derive all current Essential staff from profiles.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in (
  'customer','applicant','vendor','marketplace_head','marketplace_staff','ceo','co_ceo',
  'central_admin','finance_manager','hr_manager','it_manager','developer',
  'essential_head','essential_staff','essential_finance'
));
alter table essential_store.staff rename to previous_staff;
revoke all on essential_store.previous_staff from public,anon,authenticated;

-- Only supersede a non-customer role when a later explicit Essential selection
-- was recorded. Never replace executive, vendor or developer accounts implicitly.
with changes as (
  select p.id,p.role as prior,case s.job when 'head' then 'essential_head'
    when 'team' then 'essential_staff' when 'finance' then 'essential_finance' end as selected,
    (select a.details->>'role' from public.audit_logs a
      where a.details->>'user'=p.id::text and a.action in ('set_role','set_essential_role')
      order by a.created_at desc limit 1) as latest
  from public.profiles p join essential_store.previous_staff s on s.uid=p.id
), updated as (
  update public.profiles p set role=c.selected from changes c where p.id=c.id
    and (c.prior='customer' or (c.prior in ('marketplace_head','marketplace_staff','it_manager','hr_manager','central_admin')
      and c.latest=c.selected))
    returning p.id,c.prior,p.role
)
insert into public.audit_logs(actor,action,entity,details)
select null,'unify_account_role','profiles',jsonb_build_object('user',id,'from',prior,'role',role) from updated;

create view essential_store.staff with (security_invoker=true) as
select id as uid,case role when 'essential_head' then 'head' when 'essential_staff' then 'team'
  when 'essential_finance' then 'finance' end as job
from public.profiles where role in ('essential_head','essential_staff','essential_finance');
revoke all on essential_store.staff from public,anon,authenticated;

create or replace function essential_store.job() returns text language sql stable security definer set search_path='' as $$
  select case when auth.uid() is null then 'visitor'
    when public.my_role() in ('ceo','co_ceo') then 'ceo'
    else coalesce((select job from essential_store.staff where uid=auth.uid()),'customer') end
$$;

create function public.assign_account_role(p_user uuid,p_role text,p_expected text,
  p_registration uuid default null,p_note text default null)
returns void language plpgsql security definer set search_path='' as $$
declare
  actor_id uuid:=auth.uid();
  actor_role text:=public.my_role();
  prior text;
  protected_roles text[]:=array['ceo','co_ceo','developer'];
  essential_roles text[]:=array['essential_head','essential_staff','essential_finance'];
begin
  if actor_id is null or actor_role is null or public.has_perm('users') is not true then
    raise exception 'Users and roles access required';
  end if;
  if p_user=actor_id then raise exception 'You cannot change your own role'; end if;
  if p_role is null or p_role not in ('customer','marketplace_head','marketplace_staff','central_admin',
      'finance_manager','hr_manager','it_manager','developer','co_ceo','ceo',
      'essential_head','essential_staff','essential_finance') then raise exception 'Invalid role'; end if;
  select role into prior from public.profiles where id=p_user for update;
  if prior is null then raise exception 'User not found'; end if;
  if prior is distinct from p_expected then raise exception 'Role changed. Refresh and try again.'; end if;
  if prior in ('vendor','applicant') then raise exception 'Vendors and applicants are managed from Marketplace'; end if;
  if (prior=any(protected_roles) or p_role=any(protected_roles)) and actor_role <> 'ceo' then
    raise exception 'Only the CEO can change this role';
  end if;
  if (prior=any(essential_roles) or p_role=any(essential_roles)) and actor_role not in ('ceo','co_ceo') then
    raise exception 'Only the CEO or Co-CEO can change Essential roles';
  end if;
  if p_registration is not null then
    update public.staff_registrations set status='assigned',assigned_role=p_role,
      review_note=nullif(trim(p_note),''),reviewed_by=actor_id,reviewed_at=now()
      where id=p_registration and user_id=p_user;
    if not found then raise exception 'Registration does not match this account'; end if;
  end if;
  update public.profiles set role=p_role where id=p_user;
  if prior=any(essential_roles) or p_role=any(essential_roles) then
    insert into essential_store.history(actor,event,target) values(actor_id,
      'staff '||case p_role when 'essential_head' then 'head' when 'essential_staff' then 'team'
        when 'essential_finance' then 'finance' else 'remove' end,p_user::text);
  end if;
  insert into public.audit_logs(actor,action,entity,details)
    values(actor_id,'set_role','profiles',jsonb_build_object('user',p_user,'from',prior,'role',p_role));
end $$;
revoke all on function public.assign_account_role(uuid,text,text,uuid,text) from public,anon,authenticated;
grant execute on function public.assign_account_role(uuid,text,text,uuid,text) to authenticated;

-- Old clients must not write the retired independent assignment.
revoke all on function public.set_essential_role(uuid,text,text,uuid,text) from public,anon,authenticated;
create or replace function public.set_user_role(p_user uuid,p_role text) returns void
language plpgsql security definer set search_path='' as $$
begin
  perform public.assign_account_role(p_user,p_role,(select role from public.profiles where id=p_user));
end $$;
revoke all on function public.set_user_role(uuid,text) from public,anon,authenticated;
grant execute on function public.set_user_role(uuid,text) to authenticated;

-- The Essential People screen uses the same authorization and role change.
alter function essential_store.act(text,jsonb) rename to act_before_single_role;
revoke all on function essential_store.act_before_single_role(text,jsonb) from public,anon,authenticated;
create function essential_store.act(a text,d jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  target_id uuid;
  prior text;
  selected text;
  result jsonb;
begin
  if a='staff' then
    if essential_store.job() <> 'ceo' then raise exception 'Executive access required'; end if;
    select id,role into strict target_id,prior from public.profiles where lower(email)=lower(trim(d->>'email'));
    if prior not in ('customer','essential_staff','essential_head','essential_finance')
      or (prior='customer' and d->>'job'='remove') then raise exception 'Change this account in Users & roles'; end if;
    selected:=case d->>'job' when 'head' then 'essential_head' when 'team' then 'essential_staff'
      when 'finance' then 'essential_finance' when 'remove' then 'customer' end;
    perform public.assign_account_role(target_id,selected,prior);
    return jsonb_build_object('id',target_id);
  end if;
  if public.my_role() is distinct from 'customer' and
    (a in ('apply','withdraw') or (a='checkout' and (d->>'partner')::boolean)) then
    raise exception 'This is a management account';
  end if;
  result:=essential_store.act_before_single_role(a,d);
  if a='load' and auth.uid() is not null and public.my_role() is distinct from 'customer' then
    result:=result||jsonb_build_object('partner',false,'accountRole',public.my_role());
  end if;
  return result;
end $$;
revoke all on function essential_store.act(text,jsonb) from public,anon,authenticated;
grant execute on function essential_store.act(text,jsonb) to anon,authenticated;
create or replace function public.essential_shop(action text,payload jsonb default '{}'::jsonb) returns jsonb
language sql security invoker set search_path='' as $$select essential_store.act(action,payload)$$;
notify pgrst,'reload schema';
