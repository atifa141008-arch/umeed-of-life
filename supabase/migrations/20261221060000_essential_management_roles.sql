-- Essential assignments are independent of the account's primary role.
-- Read the same staff records as the Essential dashboard, without exposing that schema.
create function public.essential_team_roles(p_users uuid[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.has_perm('users') is not true then
    raise exception 'Users and roles access required';
  end if;
  return coalesce((
    select jsonb_object_agg(s.uid::text,case s.job
      when 'head' then 'essential_head' when 'team' then 'essential_staff'
      when 'finance' then 'essential_finance' end)
    from essential_store.staff s where s.uid=any(p_users)
  ), '{}'::jsonb);
end $$;

create function public.set_essential_role(
  p_user uuid, p_role text, p_expected text,
  p_registration uuid default null, p_note text default null
) returns void language plpgsql security definer set search_path='' as $$
declare
  actor_id uuid:=auth.uid();
  primary_role text;
  old_job text;
  next_job text;
begin
  if actor_id is null or essential_store.job() is distinct from 'ceo'
     or public.has_perm('users') is not true then
    raise exception 'Only the CEO or Co-CEO can manage Essential access';
  end if;
  if actor_id=p_user then raise exception 'You cannot change your own access'; end if;
  next_job:=case p_role when 'essential_head' then 'head' when 'essential_staff' then 'team'
    when 'essential_finance' then 'finance' when 'none' then 'remove' end;
  if next_job is null or (next_job='remove' and p_registration is not null) then
    raise exception 'Invalid Essential role';
  end if;
  select role into primary_role from public.profiles where id=p_user for update;
  if not found then raise exception 'Account not found'; end if;
  if primary_role in ('ceo','co_ceo','finance_manager','vendor','applicant','developer') and next_job<>'remove' then
    raise exception 'This account has a protected or separately managed role';
  end if;
  select job into old_job from essential_store.staff where uid=p_user for update;
  if p_expected is distinct from (case old_job when 'head' then 'essential_head' when 'team' then 'essential_staff'
    when 'finance' then 'essential_finance' else 'none' end) then
    raise exception 'Essential access has changed. Refresh and try again.';
  end if;
  if next_job='remove' then
    delete from essential_store.staff where uid=p_user;
  elsif old_job is null then
    insert into essential_store.staff(uid,job) values(p_user,next_job);
  else
    update essential_store.staff set job=next_job where uid=p_user;
  end if;
  if p_registration is not null then
    update public.staff_registrations set status='assigned', assigned_role=p_role,
      review_note=nullif(trim(p_note),''), reviewed_by=actor_id, reviewed_at=now()
      where id=p_registration and user_id=p_user;
    if not found then raise exception 'Registration does not match this account'; end if;
  end if;
  insert into essential_store.history(actor,event,target) values(actor_id,'staff '||next_job,p_user::text);
  insert into public.audit_logs(actor,action,entity,details)
    values(actor_id,'set_essential_role','essential_store.staff',
      jsonb_build_object('user',p_user,'from',p_expected,'role',p_role));
end $$;
revoke all on function public.essential_team_roles(uuid[]) from public,anon,authenticated;
revoke all on function public.set_essential_role(uuid,text,text,uuid,text) from public,anon,authenticated;
grant execute on function public.essential_team_roles(uuid[]) to authenticated;
grant execute on function public.set_essential_role(uuid,text,text,uuid,text) to authenticated;
notify pgrst, 'reload schema';
