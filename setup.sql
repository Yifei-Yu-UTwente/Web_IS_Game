-- Supabase SQL Editor, fresh install or upgrade. Back up first.
begin;
create table if not exists games(id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid(), name text not null,
  params jsonb not null, created_at timestamptz default now());
create table if not exists companies(id uuid primary key default gen_random_uuid(),
  game_id uuid not null references games on delete cascade,
  code text not null, role text not null check(role in('producer','receiver')),
  token uuid not null unique default gen_random_uuid(),
  data jsonb not null, unique(game_id,code));

-- Only the signed-in game master who owns a game can touch these tables
alter table games enable row level security;
alter table companies enable row level security;
drop policy if exists gm_games on games;
drop policy if exists gm_companies on companies;
create policy gm_games on games for all to authenticated
  using(owner=auth.uid()) with check(owner=auth.uid());
create policy gm_companies on companies for all to authenticated
  using(exists(select 1 from games g where g.id=game_id and g.owner=auth.uid()))
  with check(exists(select 1 from games g where g.id=game_id and g.owner=auth.uid()));
grant select,insert,update,delete on games,companies to authenticated;

alter table games add column if not exists rnd integer not null default 0,
 add column if not exists history jsonb not null default '[]',
 add column if not exists totals jsonb not null default '{}';
create table if not exists contracts(
 id uuid primary key default gen_random_uuid(),
 game_id uuid not null references games on delete cascade,
 producer text not null, receiver text not null, offered_by text not null,
 first_rnd integer not null, last_rnd integer not null,
 qty numeric not null, treat numeric not null, trans numeric not null, pay numeric not null,
 status text not null default 'offered', created_at timestamptz default now());
alter table contracts enable row level security;
drop policy if exists gm_read_contracts on contracts;
create policy gm_read_contracts on contracts for select to authenticated
 using(exists(select from games where id=game_id and owner=auth.uid()));
grant select on contracts to authenticated;
revoke insert,update,delete on contracts from authenticated,anon;
create index if not exists is_game_deals on contracts(game_id,status);
-- Retire old RPC overloads to avoid ambiguous PostgREST calls.
do $$ declare f regprocedure; begin
 for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace
 and proname in ('offer_contract','answer_contract','get_company') and prokind='f'
 loop execute format('drop function %s',f); end loop;
end $$;

-- Older installs may store contract inputs as integers.
do $$ declare col text; begin
 for col in select column_name from information_schema.columns
  where table_schema='public' and table_name='contracts'
  and column_name in ('qty','treat','trans','pay') and (data_type<>'numeric' or numeric_scale is not null)
 loop execute format('alter table contracts alter column %I type numeric using %I::numeric',col,col); end loop;
end $$;

create function get_company(p_token uuid) returns jsonb
language sql security definer set search_path=public,pg_temp as $$
 select jsonb_build_object('game',g.name,'code',c.code,'role',c.role,'rnd',g.rnd,
 'data',c.data,'params',g.params,'history',coalesce((select jsonb_agg(
    (select jsonb_object_agg(key,case when key=c.code then value else value-3 end)
     from jsonb_each(snap)) order by n)
    from jsonb_array_elements(g.history) with ordinality h(snap,n)),'[]'),
 'partners',(select jsonb_agg(jsonb_build_object('code',o.code,'waste',o.data->>'waste') order by o.code)
 from companies o where o.game_id=c.game_id and o.role<>c.role),
 'contracts',coalesce((select jsonb_agg(to_jsonb(k) order by created_at) from contracts k
 where k.game_id=c.game_id and c.code in(k.producer,k.receiver)),'[]'))
 from companies c join games g on g.id=c.game_id where c.token=p_token
$$;

-- Check both ledgers in every covered period, after locking the game.
create or replace function is_check_capacity(k contracts) returns void
language plpgsql set search_path=public,pg_temp as $$
declare t int; c companies; factor numeric; used numeric; capacity numeric;
begin
 for c in select * from companies where game_id=k.game_id and code in(k.producer,k.receiver) loop
  capacity:=ceil((c.data->>'demand')::numeric*(c.data->>'coef')::numeric);
  factor:=case when c.role='producer' then 1 else
   (c.data->>('s'||(select data->>'waste' from companies where game_id=k.game_id and code=k.producer)))::numeric end;
  if factor is null or factor<=0 then raise exception 'Incompatible material'; end if;
  for t in k.first_rnd..k.last_rnd loop
   select coalesce(sum(a.qty*(case when c.role='producer' then 1 else
     (c.data->>('s'||(p.data->>'waste')))::numeric end)),0) into used
   from contracts a join companies p on p.game_id=a.game_id and p.code=a.producer
   where a.game_id=k.game_id and a.status='agreed' and t between a.first_rnd and a.last_rnd
    and c.code in(a.producer,a.receiver);
   if used+k.qty*factor>capacity then raise exception '% exceeds capacity in period %',c.code,t+1; end if;
  end loop;
 end loop;
end $$;

create function offer_contract(p_token uuid,p_partner text,p_first integer,p_last integer,
 p_qty numeric,p_treat numeric,p_trans numeric,p_pay numeric) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare c companies; g games; k contracts;
begin
 select * into strict c from companies where token=p_token;
 select * into strict g from games where id=c.game_id for update;
 if not exists(select from companies where game_id=g.id and role<>c.role and code=p_partner)
 or (p_first between g.rnd and 13 and p_last between p_first and 13
 and p_qty>0 and p_qty<1e9 and p_pay between 0 and 1e9
 and p_treat between 0 and 100 and p_trans between 0 and 100
 and round(p_qty,2)=p_qty and round(p_pay,2)=p_pay and round(p_treat,2)=p_treat and round(p_trans,2)=p_trans) is not true
 then raise exception 'Check partner, periods, positive tonnes, shares and payment (max 2 decimals).'; end if;
 k.game_id:=g.id;
 k.producer:=case when c.role='producer' then c.code else p_partner end;
 k.receiver:=case when c.role='receiver' then c.code else p_partner end;
 k.qty:=p_qty; k.first_rnd:=p_first; k.last_rnd:=p_last;
 perform is_check_capacity(k);
 insert into contracts(game_id,producer,receiver,offered_by,first_rnd,last_rnd,qty,treat,trans,pay,status)
 values(g.id,k.producer,k.receiver,c.code,p_first,p_last,p_qty,p_treat,p_trans,p_pay,'offered');
end $$;

create function answer_contract(p_token uuid,p_id uuid,p_accept boolean) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare c companies; g games; k contracts;
begin
 select * into strict c from companies where token=p_token;
 select * into strict g from games where id=c.game_id for update;
 select * into strict k from contracts where id=p_id and game_id=g.id and status='offered'
 and c.code in(producer,receiver) and first_rnd>=g.rnd;
 if p_accept then
  if k.offered_by=c.code then raise exception 'Only the partner can accept'; end if;
  perform is_check_capacity(k);
 end if;
 update contracts set status=case when p_accept then 'agreed' when k.offered_by=c.code then 'cancelled' else 'rejected' end where id=k.id;
end $$;

create or replace function end_is_contract(p_game uuid,p_id uuid,p_round integer) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 perform from games where id=p_game and owner=auth.uid() and rnd=p_round for update;
 if not found then raise exception 'Refresh the game'; end if;
 update contracts set status=case when first_rnd>=p_round then 'cancelled' else status end,
 last_rnd=case when first_rnd<p_round then p_round-1 else last_rnd end
 where game_id=p_game and id=p_id and status='agreed' and last_rnd>=p_round;
end $$;

create or replace function close_is_period(p_game uuid,p_round integer) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare g games; c companies; k record; prod boolean; r numeric; u numeric; cost numeric;
 treatment numeric; freight numeric; fees numeric; transfer numeric; baseline numeric; actual numeric;
 a jsonb; snap jsonb:='{}'; factor numeric;
begin
 select * into strict g from games where id=p_game and owner=auth.uid() and rnd=p_round and rnd between 0 and 13 for update;
 for c in select * from companies where game_id=g.id loop
  prod:=c.role='producer';
  r:=ceil((c.data->>'demand')::numeric*(c.data->>'coef')::numeric);
  cost:=(c.data->>'cost')::numeric;
  baseline:=r*cost;
  u:=0; treatment:=0; freight:=0; fees:=0; transfer:=0;
  for k in select x.*,p.data->>'waste' as waste from contracts x
   join companies p on p.game_id=x.game_id and p.code=x.producer
   where x.game_id=g.id and x.status='agreed' and g.rnd between x.first_rnd and x.last_rnd
   and c.code in(x.producer,x.receiver) loop
    factor:=case when prod then 1 else (c.data->>('s'||k.waste))::numeric end;
    u:=u+k.qty*factor;
    treatment:=treatment+k.qty*(g.params->>'urc')::numeric*(case when prod then k.treat else 100-k.treat end)/100;
    freight:=freight+k.qty*(g.params->>'utc')::numeric*(g.params->'dist'->k.receiver->>k.producer)::numeric*
      (case when prod then k.trans else 100-k.trans end)/100;
    if k.first_rnd=g.rnd then
     fees:=fees+(g.params->>'cc')::numeric;
     transfer:=transfer+case when prod then -k.pay else k.pay end;
    end if;
  end loop;
  actual:=(r-u)*cost+treatment+freight+fees+transfer;
  if (u between 0 and r and baseline>0 and actual is not null) is not true then
   raise exception 'Check capacity, conversion, distance and costs for %',c.code;
  end if;
  a:=g.totals->c.code;
  a:=jsonb_build_object('u',coalesce((a->>'u')::numeric,0)+u,'r',coalesce((a->>'r')::numeric,0)+r,
   'w',coalesce((a->>'w')::numeric,0)+actual,'o',coalesce((a->>'o')::numeric,0)+baseline);
  g.totals:=jsonb_set(g.totals,array[c.code],a);
  snap:=jsonb_set(snap,array[c.code],jsonb_build_array(
   (a->>'u')::numeric/(a->>'r')::numeric,1-(a->>'w')::numeric/(a->>'o')::numeric,
   case when u=0 then 'No exchange' else trim_scale(u)::text||case when prod then ' t diverted' else ' t replaced' end end,
   jsonb_build_object('base',baseline,'used',u,'remaining',(r-u)*cost,'treatment',treatment,
   'freight',freight,'fees',fees,'transfer',transfer,'actual',actual)));
 end loop;
 if snap='{}' then raise exception 'No companies'; end if;
 update contracts set status='cancelled' where game_id=g.id and status='offered' and first_rnd<=g.rnd;
 update games set rnd=g.rnd+1,history=g.history||jsonb_build_array(snap),totals=g.totals where id=g.id;
end $$;

-- Freeze the baseline on first offer or close.
create or replace function is_freeze_settings() returns trigger language plpgsql set search_path=public,pg_temp as $$
declare gid uuid; t integer;
begin
 if tg_table_name='games' then gid:=old.id; else gid:=old.game_id; end if;
 select rnd into t from games where id=gid for update;
 if t>0 or exists(select from contracts where game_id=gid) then raise exception 'Settings locked. Create a new game to change them.'; end if;
 return new;
end $$;
drop trigger if exists is_settings on games;
create trigger is_settings before update of params on games for each row execute function is_freeze_settings();
drop trigger if exists is_settings on companies;
create trigger is_settings before update of data on companies for each row execute function is_freeze_settings();
revoke execute on function is_check_capacity(contracts),is_freeze_settings() from public,anon,authenticated;
revoke execute on function get_company(uuid),offer_contract(uuid,text,int,int,numeric,numeric,numeric,numeric),
 answer_contract(uuid,uuid,boolean),end_is_contract(uuid,uuid,int),close_is_period(uuid,int) from public,anon;
grant execute on function get_company(uuid),offer_contract(uuid,text,int,int,numeric,numeric,numeric,numeric),
 answer_contract(uuid,uuid,boolean) to anon,authenticated;
grant execute on function end_is_contract(uuid,uuid,int),close_is_period(uuid,int) to authenticated;
notify pgrst,'reload schema';
commit;
