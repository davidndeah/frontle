-- ============================================================
--  Frontle — Códigos de los videos de YouTube 🎬 → 5 🪙
--
--  Cada video enseña un código (p. ej. ANDES26). En el perfil el jugador lo
--  escribe y gana 5 monedas. Reglas, todas en el servidor:
--
--   · Un mismo código, una sola vez por jugador (PK player_id+code).
--   · Un canje por jugador y día UTC, sea del código que sea (unique day).
--   · Formato: 4–12 caracteres A–Z / 0–9. Lo que escribe el jugador se pasa a
--     mayúsculas y se le quitan espacios y guiones antes de comparar.
--   · Como mucho MAX_MISSES códigos equivocados por jugador y día: frena el
--     probar códigos al azar.
--   · Cuentas sancionadas (account_reviews con block_prizes vigente): no.
--
--  Los códigos NO se pueden leer con la clave pública (RLS sin políticas):
--  si se pudieran listar, el canje no valdría nada. Se dan de alta a mano:
--
--    insert into public.video_codes (code, video_url)
--    values ('ANDES26', 'https://youtube.com/shorts/...');
--    -- opcional: expires_at = now() + interval '14 days'
--    -- retirar uno: update public.video_codes set active = false where code = 'ANDES26';
--
--  El canje entra por la función `game` (acción "video_code"), que llama a
--  claim_video_code con service role. El cliente no puede llamarla directo.
-- ============================================================

create table if not exists public.video_codes (
  code        text primary key check (code ~ '^[A-Z0-9]{4,12}$'),
  video_url   text,
  active      boolean not null default true,
  expires_at  timestamptz,
  created_at  timestamptz not null default now()
);
alter table public.video_codes enable row level security;
revoke all on public.video_codes from anon, authenticated;

create table if not exists public.video_code_claims (
  player_id   text not null check (player_id = lower(player_id) and player_id <> ''),
  code        text not null references public.video_codes (code),
  day         int  not null check (day between 20250101 and 21001231),
  created_at  timestamptz not null default now(),
  primary key (player_id, code),
  unique (player_id, day)
);
alter table public.video_code_claims enable row level security;
revoke all on public.video_code_claims from anon, authenticated;

-- Intentos fallidos por jugador y día (anti fuerza bruta).
create table if not exists public.video_code_misses (
  player_id   text not null,
  day         int  not null,
  misses      int  not null default 0,
  primary key (player_id, day)
);
alter table public.video_code_misses enable row level security;
revoke all on public.video_code_misses from anon, authenticated;

-- Nuevo crédito en el ledger: 'video_code', siempre 5 y con ref única.
alter table public.coin_ledger drop constraint if exists coin_shape;
alter table public.coin_ledger add constraint coin_shape check (
  (kind = 'purchase' and amount > 0 and ref is not null)
  or (kind = 'refund' and amount > 0 and ref is not null)
  or (kind = 'welcome' and amount = 10)
  or (kind = 'video_code' and amount = 5 and ref is not null)
  or (kind = 'spend_hint' and amount = -3)
  or (kind = 'spend_hint_strong' and amount = -5)
  or (kind = 'spend_attempt' and amount = -5)
  or (kind = 'spend_freeze' and amount = -5)
  or (kind = 'spend_repair' and amount = -25)
  or (kind = 'spend_repair_long' and amount = -50)
);
create unique index if not exists coin_ledger_video_code_ref
  on public.coin_ledger (ref) where kind = 'video_code';

-- Devuelve un estado en vez de lanzar excepciones: así el contador de
-- fallos sobrevive (una excepción desharía su incremento).
--   'ok' | 'identity' | 'blocked' | 'too_many' | 'bad_code' | 'used_code' | 'already_today'
create or replace function public.claim_video_code(p_player text, p_secret text, p_code text)
returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_player text := lower(coalesce(p_player, ''));
  v_code   text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_day    int  := to_char(now() at time zone 'utc', 'YYYYMMDD')::int;
  v_misses int;
  max_misses constant int := 10;
begin
  if v_player !~ '^0x[0-9a-f]{40}$' or not public.check_secret(v_player, p_secret) then
    return 'identity';
  end if;
  -- Serializa los canjes del mismo jugador (dos pestañas a la vez).
  perform pg_advisory_xact_lock(hashtext('video_code:' || v_player));

  if exists (
    select 1 from public.account_reviews
     where player_id = v_player and block_prizes and (until is null or until > now())
  ) then
    return 'blocked';
  end if;

  select misses into v_misses from public.video_code_misses where player_id = v_player and day = v_day;
  if coalesce(v_misses, 0) >= max_misses then
    return 'too_many';
  end if;

  if not exists (
    select 1 from public.video_codes
     where code = v_code and active and (expires_at is null or expires_at > now())
  ) then
    insert into public.video_code_misses (player_id, day, misses) values (v_player, v_day, 1)
      on conflict (player_id, day) do update set misses = public.video_code_misses.misses + 1;
    return 'bad_code';
  end if;

  if exists (select 1 from public.video_code_claims where player_id = v_player and code = v_code) then
    return 'used_code';
  end if;
  if exists (select 1 from public.video_code_claims where player_id = v_player and day = v_day) then
    return 'already_today';
  end if;

  insert into public.video_code_claims (player_id, code, day) values (v_player, v_code, v_day);
  insert into public.coin_ledger (player_id, kind, amount, ref)
    values (v_player, 'video_code', 5, 'video:' || v_code || ':' || v_player);
  return 'ok';
end $$;

revoke execute on function public.claim_video_code(text, text, text) from public, anon, authenticated;
grant execute on function public.claim_video_code(text, text, text) to service_role;
