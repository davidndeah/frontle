-- ============================================================
--  Frontle — Fotos de perfil ("Bordys de viaje")
--
--  Catálogo, propiedad y foto elegida. El dibujo vive en el cliente
--  (frontend/app/components/Avatar.tsx, SVG en línea); aquí solo están los
--  ids, los precios y quién tiene qué. Los precios de este catálogo son los
--  que valen: los de frontend/app/lib/avatars.ts son solo para mostrar y deben
--  coincidir.
--
--  Cuatro grupos:
--   · free   — de todos, sin fila en player_avatars.
--   · coins  — buy_avatar (gasto 'spend_avatar' en el ledger; el trigger de
--              saldo aborta si no alcanza).
--   · paid   — transfer de USDT a la tesorería con etiqueta "FRTL" 0x10
--              <slot>, verificado por la función credit-coins (kind "avatar"),
--              que llama a grant_paid_avatar. No va al bote.
--   · earned — no se venden: pase completo (sello 7), racha de 30 días y
--              campeón semanal (puesto 1). Se otorgan al consultar el estado.
--
--  Todo es aditivo: main no usa nada de esto y sigue igual.
-- ============================================================

create table if not exists public.avatar_catalog (
  id        text primary key,
  tier      text not null check (tier in ('free', 'coins', 'paid', 'earned')),
  -- Byte de la etiqueta del pago directo (solo paid).
  slot      smallint unique check (slot between 1 and 255),
  coins     int check (coins > 0),
  usd_micro bigint check (usd_micro > 0), -- USDT con 6 decimales
  earn      text check (earn in ('pass', 'streak30', 'champion')),
  active    boolean not null default true,
  constraint avatar_coins_shape check ((tier = 'coins') = (coins is not null)),
  constraint avatar_paid_shape check ((tier = 'paid') = (usd_micro is not null and slot is not null)),
  constraint avatar_earn_shape check ((tier = 'earned') = (earn is not null))
);

insert into public.avatar_catalog (id, tier, slot, coins, usd_micro, earn) values
  ('clasico', 'free', null, null, null, null),
  ('lavanda', 'free', null, null, null, null),
  ('menta', 'free', null, null, null, null),
  ('coral', 'free', null, null, null, null),
  ('cielo', 'free', null, null, null, null),
  ('limon', 'free', null, null, null, null),
  ('explorador', 'coins', null, 40, null, null),
  ('aviador', 'coins', null, 40, null, null),
  ('montanista', 'coins', null, 50, null, null),
  ('marinero', 'coins', null, 50, null, null),
  ('vueltiao', 'coins', null, 60, null, null),
  ('astronauta', 'coins', null, 80, null, null),
  ('oro', 'paid', 1, null, 500000, null),
  ('galaxia', 'paid', 2, null, 500000, null),
  ('neon', 'paid', 3, null, 350000, null),
  ('diamante', 'paid', 4, null, 750000, null),
  ('viajero', 'earned', null, null, null, 'pass'),
  ('fuego', 'earned', null, null, null, 'streak30'),
  ('campeon', 'earned', null, null, null, 'champion')
on conflict (id) do update set
  tier = excluded.tier, slot = excluded.slot, coins = excluded.coins,
  usd_micro = excluded.usd_micro, earn = excluded.earn;

create table if not exists public.player_avatars (
  player_id   text not null check (player_id ~ '^0x[0-9a-f]{40}$'),
  avatar_id   text not null references public.avatar_catalog (id),
  source      text not null check (source in ('coins', 'paid', 'earned')),
  ref         text,
  acquired_at timestamptz not null default now(),
  primary key (player_id, avatar_id)
);
-- Un pago directo (hash de la tx) entrega una sola foto.
create unique index if not exists player_avatars_paid_ref
  on public.player_avatars (ref) where source = 'paid';

create table if not exists public.player_avatar_choice (
  player_id  text primary key check (player_id ~ '^0x[0-9a-f]{40}$'),
  avatar_id  text not null references public.avatar_catalog (id),
  updated_at timestamptz not null default now()
);

-- Lectura pública (se pintan en los rankings); escritura solo por funciones.
alter table public.avatar_catalog enable row level security;
alter table public.player_avatars enable row level security;
alter table public.player_avatar_choice enable row level security;
drop policy if exists avatar_catalog_public_read on public.avatar_catalog;
create policy avatar_catalog_public_read on public.avatar_catalog for select using (true);
drop policy if exists player_avatars_public_read on public.player_avatars;
create policy player_avatars_public_read on public.player_avatars for select using (true);
drop policy if exists player_avatar_choice_public_read on public.player_avatar_choice;
create policy player_avatar_choice_public_read on public.player_avatar_choice for select using (true);
grant select on public.avatar_catalog, public.player_avatars, public.player_avatar_choice to anon, authenticated;

-- Gasto en el ledger: el importe lo fija buy_avatar desde el catálogo.
alter table public.coin_ledger drop constraint if exists coin_shape;
alter table public.coin_ledger add constraint coin_shape check (
  (kind = 'purchase' and amount > 0 and ref is not null)
  or (kind = 'refund' and amount > 0 and ref is not null)
  or (kind = 'welcome' and amount = 10)
  or (kind = 'video_code' and amount = 5 and ref is not null)
  or (kind = 'return_bonus' and amount = 5 and ref is not null)
  or (kind = 'welcome_pass' and amount in (3, 5, 15) and ref is not null)
  or (kind = 'spend_hint' and amount = -3)
  or (kind = 'spend_hint_strong' and amount = -5)
  or (kind = 'spend_attempt' and amount = -5)
  or (kind = 'spend_freeze' and amount = -5)
  or (kind = 'spend_repair' and amount = -25)
  or (kind = 'spend_repair_long' and amount = -50)
  or (kind = 'spend_avatar' and amount < 0 and ref is not null)
);
create unique index if not exists coin_ledger_spend_avatar_ref
  on public.coin_ledger (ref) where kind = 'spend_avatar';

-- Otorga las fotos ganadas que correspondan (idempotente).
create or replace function public.grant_earned_avatars(p_player text)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_player text := lower(coalesce(p_player, ''));
begin
  if v_player !~ '^0x[0-9a-f]{40}$' then return; end if;
  -- Pase completo: cobró el sello 7 (las sancionadas no cobran, así que no entran).
  if exists (select 1 from public.coin_ledger
              where kind = 'welcome_pass' and ref = 'pass:' || v_player || ':7') then
    insert into public.player_avatars (player_id, avatar_id, source) values (v_player, 'viajero', 'earned')
      on conflict do nothing;
  end if;
  if exists (select 1 from public.player_progress
              where lower(player_id) = v_player and streak >= 30) then
    insert into public.player_avatars (player_id, avatar_id, source) values (v_player, 'fuego', 'earned')
      on conflict do nothing;
  end if;
  if exists (select 1 from public.weekly_winners
              where lower(winner_address) = v_player and place = 1) then
    insert into public.player_avatars (player_id, avatar_id, source) values (v_player, 'campeon', 'earned')
      on conflict do nothing;
  end if;
end $$;
revoke execute on function public.grant_earned_avatars(text) from public, anon, authenticated;

-- Estado para la tienda: fotos propias (otorgando las ganadas) y la elegida.
-- Abierta a anon: solo lee datos ya públicos y otorga lo que ya se ganó.
create or replace function public.avatar_status(p_player text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_player text := lower(coalesce(p_player, ''));
begin
  if v_player !~ '^0x[0-9a-f]{40}$' then
    return jsonb_build_object('owned', '[]'::jsonb, 'current', null);
  end if;
  perform public.grant_earned_avatars(v_player);
  return jsonb_build_object(
    'owned', coalesce((select jsonb_agg(avatar_id order by acquired_at)
                         from public.player_avatars where player_id = v_player), '[]'::jsonb),
    'current', (select avatar_id from public.player_avatar_choice where player_id = v_player)
  );
end $$;
grant execute on function public.avatar_status(text) to anon, authenticated;

-- Compra con monedas. Devuelve el precio cobrado. Errores:
--   P0002 identidad · P0003 no se vende con monedas · P0004 ya es tuya ·
--   P0001 saldo insuficiente (trigger del ledger).
create or replace function public.buy_avatar(p_player text, p_secret text, p_avatar text)
returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_player text := lower(coalesce(p_player, ''));
  v_price  int;
  v_ref    text;
begin
  if v_player !~ '^0x[0-9a-f]{40}$' or not public.check_secret(v_player, p_secret) then
    raise exception 'identidad no verificada' using errcode = 'P0002';
  end if;
  select coins into v_price from public.avatar_catalog
   where id = p_avatar and tier = 'coins' and active;
  if v_price is null then
    raise exception 'foto no comprable con monedas' using errcode = 'P0003';
  end if;
  perform pg_advisory_xact_lock(hashtext('avatar:' || v_player));
  if exists (select 1 from public.player_avatars where player_id = v_player and avatar_id = p_avatar) then
    raise exception 'ya es tuya' using errcode = 'P0004';
  end if;
  v_ref := 'avatar:' || v_player || ':' || p_avatar;
  insert into public.coin_ledger (player_id, kind, amount, ref) values (v_player, 'spend_avatar', -v_price, v_ref);
  insert into public.player_avatars (player_id, avatar_id, source, ref) values (v_player, p_avatar, 'coins', v_ref);
  insert into public.player_avatar_choice (player_id, avatar_id) values (v_player, p_avatar)
    on conflict (player_id) do update set avatar_id = excluded.avatar_id, updated_at = now();
  return v_price;
end $$;
grant execute on function public.buy_avatar(text, text, text) to anon, authenticated;

-- Elegir foto (gratis, comprada o ganada). p_avatar null = volver a la inicial.
create or replace function public.set_avatar(p_player text, p_secret text, p_avatar text)
returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_player text := lower(coalesce(p_player, ''));
begin
  if v_player !~ '^0x[0-9a-f]{40}$' or not public.check_secret(v_player, p_secret) then
    raise exception 'identidad no verificada' using errcode = 'P0002';
  end if;
  if p_avatar is null then
    delete from public.player_avatar_choice where player_id = v_player;
    return null;
  end if;
  perform public.grant_earned_avatars(v_player);
  if not exists (select 1 from public.avatar_catalog where id = p_avatar and tier = 'free' and active)
     and not exists (select 1 from public.player_avatars where player_id = v_player and avatar_id = p_avatar) then
    raise exception 'esa foto no es tuya' using errcode = 'P0003';
  end if;
  insert into public.player_avatar_choice (player_id, avatar_id) values (v_player, p_avatar)
    on conflict (player_id) do update set avatar_id = excluded.avatar_id, updated_at = now();
  return p_avatar;
end $$;
grant execute on function public.set_avatar(text, text, text) to anon, authenticated;

-- Pago directo verificado por credit-coins (solo service_role).
-- Devuelve: 'granted' | 'owned' | 'bad_slot' | 'underpaid'.
create or replace function public.grant_paid_avatar(p_player text, p_slot int, p_wei numeric, p_ref text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_player text := lower(coalesce(p_player, ''));
  v_id     text;
  v_price  bigint;
begin
  select id, usd_micro into v_id, v_price from public.avatar_catalog
   where tier = 'paid' and slot = p_slot and active;
  if v_id is null then return jsonb_build_object('status', 'bad_slot'); end if;
  if p_wei < v_price then return jsonb_build_object('status', 'underpaid', 'avatar', v_id); end if;
  perform pg_advisory_xact_lock(hashtext('avatar:' || v_player));
  if exists (select 1 from public.player_avatars where source = 'paid' and ref = p_ref)
     or exists (select 1 from public.player_avatars where player_id = v_player and avatar_id = v_id) then
    return jsonb_build_object('status', 'owned', 'avatar', v_id);
  end if;
  insert into public.player_avatars (player_id, avatar_id, source, ref) values (v_player, v_id, 'paid', p_ref);
  insert into public.player_avatar_choice (player_id, avatar_id) values (v_player, v_id)
    on conflict (player_id) do update set avatar_id = excluded.avatar_id, updated_at = now();
  return jsonb_build_object('status', 'granted', 'avatar', v_id);
end $$;
revoke execute on function public.grant_paid_avatar(text, int, numeric, text) from public, anon, authenticated;
grant execute on function public.grant_paid_avatar(text, int, numeric, text) to service_role;
