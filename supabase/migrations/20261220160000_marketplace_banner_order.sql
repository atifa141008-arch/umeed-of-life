-- One transaction for a move. A stale list must be refreshed, never partially saved.
create or replace function public.move_marketplace_banner(p_ids uuid[], p_index integer, p_direction integer)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  ordered uuid[];
  destination integer := p_index + p_direction;
begin
  if not coalesce(public.has_perm('banners'), false) then
    raise exception 'Banner access required' using errcode = '42501';
  end if;
  perform 1 from public.banners order by id for update;
  select array_agg(id order by sort_order, created_at, id) into ordered from public.banners;
  if ordered is null or ordered is distinct from p_ids then
    raise exception 'The banner order changed. Refresh and try again.';
  end if;
  if p_direction is null or p_index is null or p_direction not in (-1, 1)
      or p_index not between 1 and cardinality(ordered) or destination not between 1 and cardinality(ordered) then
    raise exception 'Invalid banner position';
  end if;
  ordered[destination] := p_ids[p_index];
  ordered[p_index] := p_ids[destination];
  update public.banners as b set sort_order = r.pos::integer
    from unnest(ordered) with ordinality as r(id, pos)
    where b.id = r.id and b.sort_order is distinct from r.pos;
end;
$$;
revoke all on function public.move_marketplace_banner(uuid[], integer, integer) from public, anon;
grant execute on function public.move_marketplace_banner(uuid[], integer, integer) to authenticated;
