-- Run once in Supabase: SQL Editor > New query
create table games(id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid(), name text not null,
  params jsonb not null, created_at timestamptz default now());
create table companies(id uuid primary key default gen_random_uuid(),
  game_id uuid not null references games on delete cascade,
  code text not null, role text not null check(role in('producer','receiver')),
  token uuid not null unique default gen_random_uuid(),
  data jsonb not null, unique(game_id,code));

-- Only the signed-in game master who owns a game can touch these tables
alter table games enable row level security;
alter table companies enable row level security;
create policy gm_games on games for all to authenticated
  using(owner=auth.uid()) with check(owner=auth.uid());
create policy gm_companies on companies for all to authenticated
  using(exists(select 1 from games g where g.id=game_id and g.owner=auth.uid()))
  with check(exists(select 1 from games g where g.id=game_id and g.owner=auth.uid()));
grant select,insert,update,delete on games,companies to authenticated;

-- Groups have no table access: their secret link calls this function only
create function get_company(p_token uuid) returns jsonb
language sql security definer set search_path=public as $$
  select jsonb_build_object('game',g.name,'code',c.code,'role',c.role,
    'data',c.data,'params',g.params,
    'partners',(select jsonb_agg(jsonb_build_object('code',o.code,'waste',o.data->>'waste') order by o.code)
                from companies o where o.game_id=c.game_id and o.role<>c.role))
  from companies c join games g on g.id=c.game_id where c.token=p_token
$$;
revoke all on function get_company(uuid) from public;
grant execute on function get_company(uuid) to anon,authenticated;
