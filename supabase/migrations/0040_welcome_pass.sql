-- ============================================================
--  Frontle — Pase de bienvenida: tarjeta de 8 sellos
--
--  Efecto de progreso regalado (Nunes & Drèze, 2006): la tarjeta nace con el
--  sello "Bienvenida" ya puesto y el primer reto pone el segundo, así que el
--  jugador la ve 2/8 desde su primer día. Cada día distinto con reto diario
--  terminado pone un sello y paga monedas:
--
--     día 1: 3 🪙 · días 2–6: 5 🪙 · día 7: 15 🪙   (total 43 🪙)
--
--  Reglas, todas en el servidor:
--   · Solo jugadores cuyo primer reto es de PASS_START (20261220) en adelante.
--   · Ventana de 14 días desde el primer reto; los días NO tienen que ser
--     seguidos (dar margen motiva más que la regla rígida).
--   · Un pago por sello y jugador (ref única 'pass:<wallet>:<n>').
--   · El sello 2 no paga si el jugador ya cobró el bono de regreso (0039):
--     es el mismo premio, no se cobra dos veces.
--   · Solo wallets y nunca a cuentas sancionadas.
--
--  Lo llama la función `game` en "finish" (solo si el cliente manda pass:true,
--  para que main siga con el bono de regreso hasta que el pase salga de dev).
--  Devuelve jsonb: { eligible, stamps, coins, first_day, expires_day }.
-- ============================================================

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
);
create unique index if not exists coin_ledger_welcome_pass_ref
  on public.coin_ledger (ref) where kind = 'welcome_pass';

create or replace function public.grant_pass_stamp(p_player text, p_day int)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  pass_start constant int := 20261220;
  v_player  text := lower(coalesce(p_player, ''));
  v_first   int;
  v_expires int;
  v_n       int;
  v_coins   int := 0;
  v_reward  int;
begin
  if v_player !~ '^0x[0-9a-f]{40}$' then
    return jsonb_build_object('eligible', false);
  end if;
  perform pg_advisory_xact_lock(hashtext('welcome_pass:' || v_player));

  select min(day) into v_first from public.scores where lower(player_id) = v_player;
  if v_first is null or v_first < pass_start then
    return jsonb_build_object('eligible', false);
  end if;
  v_expires := to_char(to_date(v_first::text, 'YYYYMMDD') + 13, 'YYYYMMDD')::int;
  if p_day > v_expires then
    return jsonb_build_object('eligible', false, 'first_day', v_first, 'expires_day', v_expires);
  end if;

  select count(distinct day) into v_n from public.scores
   where lower(player_id) = v_player and day between v_first and p_day;
  if v_n > 7 then
    return jsonb_build_object('eligible', true, 'stamps', 7, 'coins', 0, 'first_day', v_first, 'expires_day', v_expires);
  end if;

  v_reward := case when v_n = 1 then 3 when v_n = 7 then 15 else 5 end;

  if exists (
    select 1 from public.account_reviews
     where player_id = v_player and block_prizes and (until is null or until > now())
  ) then
    v_reward := 0;
  end if;
  if v_n = 2 and exists (
    select 1 from public.coin_ledger where kind = 'return_bonus' and player_id = v_player
  ) then
    v_reward := 0;
  end if;

  if v_reward > 0 and not exists (
    select 1 from public.coin_ledger where kind = 'welcome_pass' and ref = 'pass:' || v_player || ':' || v_n
  ) then
    insert into public.coin_ledger (player_id, kind, amount, ref)
      values (v_player, 'welcome_pass', v_reward, 'pass:' || v_player || ':' || v_n);
    v_coins := v_reward;
  end if;

  return jsonb_build_object('eligible', true, 'stamps', v_n, 'coins', v_coins,
                            'first_day', v_first, 'expires_day', v_expires);
end $$;

revoke execute on function public.grant_pass_stamp(text, int) from public, anon, authenticated;
grant execute on function public.grant_pass_stamp(text, int) to service_role;
