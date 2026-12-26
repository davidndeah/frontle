-- ============================================================
--  Frontle — Bono de regreso: vuelve mañana → +5 🪙
--
--  El 73 % de los jugadores nuevos juega un solo día (nov–dic 2026). Al
--  terminar su primer reto diario se le promete un premio por volver al día
--  siguiente; aquí se cumple. Reglas, todas en el servidor:
--
--   · Solo una vez en la vida por jugador (ref única 'return:<wallet>').
--   · Se cobra al TERMINAR el reto diario del día D si el jugador tiene marca
--     en exactamente un día anterior y ese día es D-1 (día UTC). Volver al
--     tercer día o más tarde ya no cuenta: la promesa es "mañana".
--   · Solo wallets (coin_wallet_only) y nunca a cuentas sancionadas.
--
--  Lo llama la función `game` en "finish", después de insertar la marca, con
--  service role. Devuelve un estado para que el cliente sepa qué enseñar:
--   'granted'  → acaba de ganar el bono
--   'tomorrow' → hoy es su primer día con marca: que vuelva mañana
--   'no'       → nada que enseñar (ya lo cobró, volvió tarde, sancionado…)
-- ============================================================

alter table public.coin_ledger drop constraint if exists coin_shape;
alter table public.coin_ledger add constraint coin_shape check (
  (kind = 'purchase' and amount > 0 and ref is not null)
  or (kind = 'refund' and amount > 0 and ref is not null)
  or (kind = 'welcome' and amount = 10)
  or (kind = 'video_code' and amount = 5 and ref is not null)
  or (kind = 'return_bonus' and amount = 5 and ref is not null)
  or (kind = 'spend_hint' and amount = -3)
  or (kind = 'spend_hint_strong' and amount = -5)
  or (kind = 'spend_attempt' and amount = -5)
  or (kind = 'spend_freeze' and amount = -5)
  or (kind = 'spend_repair' and amount = -25)
  or (kind = 'spend_repair_long' and amount = -50)
);
create unique index if not exists coin_ledger_return_bonus_ref
  on public.coin_ledger (ref) where kind = 'return_bonus';

create or replace function public.grant_return_bonus(p_player text, p_day int)
returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_player text := lower(coalesce(p_player, ''));
  v_today  date := to_date(p_day::text, 'YYYYMMDD');
  v_prev   int[];
begin
  if v_player !~ '^0x[0-9a-f]{40}$' then
    return 'no';
  end if;
  -- Serializa los cierres del mismo jugador (dos niveles a la vez).
  perform pg_advisory_xact_lock(hashtext('return_bonus:' || v_player));

  if exists (select 1 from public.coin_ledger where kind = 'return_bonus' and player_id = v_player) then
    return 'no';
  end if;

  -- Días distintos con marca ANTES de hoy (como mucho 2: basta para decidir).
  select array_agg(d) into v_prev from (
    select distinct day d from public.scores
     where lower(player_id) = v_player and day < p_day
     order by d desc limit 2
  ) x;

  if v_prev is null then
    return 'tomorrow';
  end if;
  if array_length(v_prev, 1) <> 1
     or to_date(v_prev[1]::text, 'YYYYMMDD') <> v_today - 1 then
    return 'no';
  end if;

  if exists (
    select 1 from public.account_reviews
     where player_id = v_player and block_prizes and (until is null or until > now())
  ) then
    return 'no';
  end if;

  insert into public.coin_ledger (player_id, kind, amount, ref)
    values (v_player, 'return_bonus', 5, 'return:' || v_player)
    on conflict do nothing;
  return 'granted';
end $$;

revoke execute on function public.grant_return_bonus(text, int) from public, anon, authenticated;
grant execute on function public.grant_return_bonus(text, int) to service_role;
