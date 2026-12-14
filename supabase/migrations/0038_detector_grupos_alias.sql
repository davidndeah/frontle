-- ============================================================
--  Frontle — Detector de copias: + GRUPOS y + ALIAS (sin falsos positivos)
--
--  Reemplaza detect_answer_copying (0030). La regla de 0030 se queda IGUAL
--  (regla 'pareja'): nadie que hoy cae deja de caer. Encima se suman dos
--  reglas estrictas, pensadas para no tocar a jugadores honestos:
--
--  · 'grupo' — tres o más wallets que rotan quién resuelve y quién copia
--    (ABUNDANTGRACE / ADG / Chasing, semana 7-dic). Ninguna pareja junta
--    3 días, pero el grupo sí. Para no arrastrar a gente honesta:
--      - una coincidencia cuenta solo si la copia tardó la MITAD o menos que
--        el original (y <= 25 s), dentro de 60 min de que este terminara.
--        Dos expertos que encuentran la misma cadena óptima en 5–8 s no
--        cumplen eso: quien copia no piensa, quien resolvió primero sí;
--      - dos wallets se unen solo si coinciden en 2 DÍAS distintos (no 3
--        niveles del mismo día);
--      - el grupo cuenta si suma 3+ días y 2+ coincidencias fuera de easy;
--      - dentro del grupo se marca solo a quien COPIÓ de otro miembro en 2+
--        días, o a quien le PASÓ respuestas al grupo en 3+ días. Quien solo
--        aparece de rebote no se marca;
--      - un grupo de más de 8 wallets no se sanciona solo: sale en la
--        consulta como 'revisar' para mirarlo a mano.
--    Calibrado con las semanas 16-nov a 7-dic: grupos de 2–6 wallets; la
--    versión laxa (sin la regla de la mitad) armaba grupos de 19 y de 65.
--
--  · 'alias' — una wallet con el MISMO alias que una cuenta sancionada (p. ej.
--    "Dragonborn" estrenó 0xfc61 el 6-dic con 0x6387 sancionada), que estrenó
--    después de la sanción y que esa semana tiene una coincidencia estricta
--    (la de arriba) con la cuenta o con sus socios. Solo el alias no basta:
--    hay ~100 alias repetidos entre jugadores distintos.
--
--  Castigo: una semana sin premio semanal (la semana en que se copió). El
--  detector corre el lunes 00:05, close-week a las 00:20, y la sanción vence
--  a la 01:00: la semana nueva ya la juegan. El diario no se toca. Una sanción
--  más larga que ya exista se respeta (greatest).
--
--  Filas manuales: antes el detector nunca las tocaba, y una sanción manual
--  vencida dejaba la cuenta inmune para siempre (ABUNDANTGRACE / ADG / Shalom,
--  vencida el 30-nov). Ahora una vencida se reemplaza; una manual vigente o
--  sin fecha la decidió una persona y no se toca.
--
--  La firma cambia (columna `rule`): se borra y se recrea. El cron
--  'frontle-detect-copying' llama sin argumentos y sigue igual.
--
--  Probar sin aplicar:  select * from detect_answer_copying('2026-12-07', false);
-- ============================================================

drop function if exists public.detect_answer_copying(date, boolean);

create or replace function public.detect_answer_copying(
  p_week_start date default ((date_trunc('week', now() at time zone 'utc'))::date - 7),
  p_apply boolean default true
)
returns table (player_id text, partners text[], days int, events int, rule text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
declare
  d0 int := to_char(p_week_start, 'YYYYMMDD')::int;
  d1 int := to_char(p_week_start + 6, 'YYYYMMDD')::int;
  v_until timestamptz := (p_week_start + 7)::timestamptz + interval '1 hour';
  max_grupo constant int := 8;
begin
  create temp table if not exists _copy_s (
    p text, day int, level text, chain text, started_at timestamptz, finished_at timestamptz, time_ms int
  ) on commit drop;
  create temp table if not exists _copy_hits (
    player_id text primary key, partners text[], days int, events int, rule text
  ) on commit drop;
  truncate _copy_s;
  truncate _copy_hits;

  insert into _copy_s
  select lower(g.player_id), g.day, g.level, g.chain::text, g.started_at, g.finished_at, g.time_ms
    from game_sessions g
   where g.finished_at is not null and g.chain is not null and g.day between d0 and d1;

  -- ---------- 0) Pareja: la regla de 0030, sin cambios ----------
  with ev as (
    select a.p fuente, b.p copia, a.day, a.level
      from _copy_s a
      join _copy_s b on a.day = b.day and a.level = b.level and a.chain = b.chain and a.p <> b.p
             and b.started_at >= a.started_at
             and b.started_at <= a.finished_at + interval '10 minutes'
             and b.time_ms < a.time_ms
             and b.time_ms <= 25000
  ),
  pares as (
    select least(fuente, copia) w1, greatest(fuente, copia) w2,
           count(distinct day)::int dias, count(*)::int eventos
      from ev
     group by 1, 2
    having count(distinct day) >= 3 and count(*) filter (where level <> 'easy') >= 2
  )
  insert into _copy_hits (player_id, partners, days, events, rule)
  select w, array_agg(distinct otro order by otro), max(dias), sum(eventos)::int, 'pareja'
    from (select w1 w, w2 otro, dias, eventos from pares
          union all
          select w2, w1, dias, eventos from pares) x
   group by w;

  -- ---------- 1) Grupo (estricto) ----------
  with recursive ev as (
    select a.p src, b.p cop, least(a.p, b.p) w1, greatest(a.p, b.p) w2, a.day, a.level
      from _copy_s a
      join _copy_s b on a.day = b.day and a.level = b.level and a.chain = b.chain and a.p <> b.p
             and b.started_at >= a.started_at
             and b.started_at <= a.finished_at + interval '60 minutes'
             and b.time_ms * 2 <= a.time_ms
             and b.time_ms <= 25000
  ),
  edges as (
    select w1, w2 from ev group by w1, w2 having count(distinct day) >= 2
  ),
  und as (
    select w1 a, w2 b from edges union select w2, w1 from edges
  ),
  reach (root, node) as (
    select a, a from und
    union
    select r.root, u.b from reach r join und u on u.a = r.node
  ),
  comp as (
    select node, min(root) grp from reach group by node
  ),
  gstats as (
    select c.grp, count(distinct e.day)::int dias, count(*)::int eventos,
           (select count(*) from comp c3 where c3.grp = c.grp)::int tam
      from ev e
      join edges ed on ed.w1 = e.w1 and ed.w2 = e.w2
      join comp c on c.node = e.w1
     group by c.grp
    having count(distinct e.day) >= 3 and count(*) filter (where e.level <> 'easy') >= 2
  ),
  miembro as (
    select c.node p, c.grp, g.dias, g.eventos, g.tam from comp c join gstats g on g.grp = c.grp
  ),
  indiv as (
    select m.*,
           (select count(distinct e.day) from ev e join miembro m2 on m2.p = e.src and m2.grp = m.grp
             where e.cop = m.p) dias_copiando,
           (select count(distinct e.day) from ev e join miembro m2 on m2.p = e.cop and m2.grp = m.grp
             where e.src = m.p) dias_pasando
      from miembro m
  )
  insert into _copy_hits (player_id, partners, days, events, rule)
  select i.p,
         (select array_agg(m2.p order by m2.p) from miembro m2 where m2.grp = i.grp and m2.p <> i.p),
         i.dias, i.eventos,
         case when i.tam > max_grupo then 'revisar' else 'grupo' end
    from indiv i
   where i.dias_copiando >= 2 or i.dias_pasando >= 3
  on conflict (player_id) do nothing;

  -- ---------- 2) Alias heredado ----------
  with ev as (
    select a.p x, b.p y
      from _copy_s a
      join _copy_s b on a.day = b.day and a.level = b.level and a.chain = b.chain and a.p <> b.p
             and b.started_at >= a.started_at
             and b.started_at <= a.finished_at + interval '60 minutes'
             and b.time_ms * 2 <= a.time_ms
             and b.time_ms <= 25000
  ),
  linked as (select x a, y b from ev union select y, x from ev),
  sancionadas as (
    select ar.player_id p, ar.created_at desde,
           coalesce(array(select jsonb_array_elements_text(ar.evidence -> 'partners')), '{}') socios
      from account_reviews ar
     where ar.block_prizes
       and ar.created_at <= (p_week_start + 7)::timestamptz
       and (ar.until is null or ar.until > p_week_start::timestamptz)
    union all
    select h.player_id, p_week_start::timestamptz, h.partners from _copy_hits h where h.rule <> 'revisar'
  ),
  alias_sanc as (
    select sa.p, sa.desde, sa.socios, lower(trim(pn.name)) k
      from sancionadas sa join player_names pn on pn.player_id = sa.p
  ),
  primera as (
    select lower(sc.player_id) p, min(sc.created_at) t from scores sc
     where sc.player_id is not null and sc.player_id <> '' group by 1
  ),
  cand as (
    select pn.player_id nuevo, a.p origen
      from player_names pn
      join alias_sanc a on lower(trim(pn.name)) = a.k and pn.player_id <> a.p
      join primera f on f.p = pn.player_id and f.t >= a.desde - interval '7 days'
     where exists (
         select 1 from linked l
          where l.a = pn.player_id and (l.b = a.p or l.b = any (a.socios))
       )
  )
  insert into _copy_hits (player_id, partners, days, events, rule)
  select nuevo, array_agg(distinct origen order by origen), 0, 0, 'alias'
    from cand group by nuevo
  on conflict (player_id) do nothing;

  return query select h.player_id, h.partners, h.days, h.events, h.rule from _copy_hits h;

  if p_apply then
    insert into account_reviews as ar (player_id, reason, block_prizes, notify, until, scope, source, evidence)
    select h.player_id,
           'auto ' || to_char(p_week_start, 'YYYY-MM-DD') || ' (' || h.rule || '): '
             || case when h.rule = 'alias' then 'mismo alias que la cuenta sancionada '
                     else 'respuestas copiadas con ' end
             || array_to_string(h.partners[1:8], ', ')
             || case when cardinality(h.partners) > 8 then ' y ' || (cardinality(h.partners) - 8) || ' más' else '' end,
           true, true, v_until, 'weekly', 'auto',
           jsonb_build_object('week_start', p_week_start, 'rule', h.rule, 'partners', h.partners,
                              'days', h.days, 'events', h.events)
      from _copy_hits h
     where h.rule <> 'revisar'
    on conflict (player_id) do update
       set reason       = excluded.reason
                          || case when ar.source = 'manual' then ' | antes (manual): ' || ar.reason else '' end,
           block_prizes = true,
           notify       = true,
           scope        = case when ar.source = 'manual' then excluded.scope else ar.scope end,
           source       = 'auto',
           until        = greatest(coalesce(ar.until, excluded.until), excluded.until),
           evidence     = excluded.evidence
     -- Auto: se renueva siempre. Manual: solo si ya venció.
     where ar.source = 'auto' or (ar.until is not null and ar.until <= now());
  end if;
end;
$$;

revoke all on function public.detect_answer_copying(date, boolean) from public, anon, authenticated;
