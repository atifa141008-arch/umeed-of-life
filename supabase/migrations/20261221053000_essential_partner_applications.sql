-- Keep application data on the existing private row. The snapshot allows only
-- the applicant and Essential leadership to read these rows.
alter table essential_store.partners
  add column application jsonb,
  add column submitted_at timestamptz;

-- Reuse all existing permission, status, audit and resubmission logic. Only
-- the new dispatcher may call the original four-field write path.
alter function essential_store.act(text,jsonb) rename to act_core;
revoke all on function essential_store.act_core(text,jsonb) from public,anon,authenticated;

create function essential_store.act(a text,d jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  applicant uuid:=auth.uid();
  data jsonb:='{}'::jsonb;
  account_email text;
  field text;
  val text;
  limits record;
  interests jsonb:=d->'interests';
  result jsonb;
begin
  if a is distinct from 'apply' then return essential_store.act_core(a,d); end if;
  if applicant is null or jsonb_typeof(d) is distinct from 'object' or length(d::text)>12000 then
    raise exception 'Sign in and check your application.';
  end if;
  select email into account_email from auth.users where id=applicant;
  if nullif(trim(account_email),'') is null then raise exception 'Use an account with an email address.'; end if;

  for limits in select * from (values
    ('name',2,100), ('city',2,70), ('area',2,120), ('store',2,100),
    ('audience',3,150), ('plan',20,800), ('profile',0,240)
  ) as fields(key,minimum,maximum) loop
    val:=regexp_replace(coalesce(d->>limits.key,''),'^[[:space:]]+|[[:space:]]+$','','g');
    if (d ? limits.key and jsonb_typeof(d->limits.key)<>'string')
       or length(val) not between limits.minimum and limits.maximum then
      raise exception 'Check the % field in your application.',limits.key;
    end if;
    data:=data||jsonb_build_object(limits.key,val);
  end loop;
  foreach field in array array['phone','whatsapp'] loop
    val:=regexp_replace(d->>field,'[[:space:]()-]','','g');
    if jsonb_typeof(d->field) is distinct from 'string' or val !~ '^(0|[+]?92)3[0-9]{9}$' then
      raise exception 'Enter a valid Pakistani mobile number for %.',field;
    end if;
    data:=data||jsonb_build_object(field,'0'||right(val,10));
  end loop;
  if coalesce(d->>'province','') not in ('Punjab','Sindh','Khyber Pakhtunkhwa','Balochistan','Islamabad Capital Territory','Azad Jammu and Kashmir','Gilgit-Baltistan')
    or coalesce(d->>'businessType','') not in ('Individual','Sole proprietor','Partnership','Company')
    or coalesce(d->>'channel','') not in ('WhatsApp','Instagram','Facebook','TikTok','Daraz','Umeed Marketplace','Website','In person','Other')
    or coalesce(d->>'experience','') not in ('Just starting','Under 1 year','1 to 3 years','Over 3 years')
    or coalesce(d->>'volume','') not in ('1 to 10','11 to 50','51 to 100','Over 100')
  then raise exception 'Check your location, business and selling details.'; end if;
  if data->>'profile'='' and d->>'experience'<>'Just starting'
     and d->>'channel' in ('Instagram','Facebook','TikTok','Daraz','Website','Umeed Marketplace')
  then raise exception 'Enter your public store link or handle.'; end if;
  if data->>'profile'<>'' and (data->>'profile') !~* '^(https?://[^[:space:]/?#]+[.][^[:space:]]+|@[a-z0-9_.-]{2,80})$'
  then raise exception 'Use a public link starting with https:// or an @handle.'; end if;
  if jsonb_typeof(interests) is distinct from 'array' then raise exception 'Choose your product categories.'; end if;
  if jsonb_array_length(interests) not between 1 and 7
     or not (interests <@ '["Skincare","Makeup","Fragrance","Haircare","Body care","Tools","Accessories"]'::jsonb)
     or jsonb_array_length(interests)<>(select count(distinct value) from jsonb_array_elements_text(interests))
  then raise exception 'Choose valid product categories.'; end if;
  if d->'consent' is distinct from 'true'::jsonb then raise exception 'Confirm the application before submitting.'; end if;

  result:=essential_store.act_core('apply',jsonb_build_object(
    'name',data->>'name','phone',data->>'phone','city',data->>'city','channel',d->>'channel'));
  update essential_store.partners set submitted_at=now(),
    application=(data - 'name' - 'phone' - 'city') || jsonb_build_object(
      'email',account_email,'province',d->>'province','businessType',d->>'businessType',
      'experience',d->>'experience','volume',d->>'volume','interests',interests,'consent',true)
    where uid=applicant and status='pending';
  if not found then raise exception 'Could not submit application.'; end if;
  return result;
end $$;
revoke all on function essential_store.act(text,jsonb) from public,anon,authenticated;
grant execute on function essential_store.act(text,jsonb) to anon,authenticated;
create or replace function public.essential_shop(action text,payload jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select essential_store.act(action,payload)
$$;
