-- =============================================================================
-- Alteração à base de dados — cor do restaurante, "estudantes que viram hoje" e duelo de pratos (2 dez 2026)
-- Estado: APLICADA a 2 dez 2026 (migração "cor_vistas_e_duelos"), depois do OK do Rodrigo (ideias 7, 38 e 23).
-- =============================================================================
--
-- O que muda:
--   1. restaurantes.cor: o restaurante escolhe a cor da sua página (ideia 7). null = a cor normal da app.
--   2. Tabela vistas: que clientes abriram a página de cada restaurante hoje (uma linha por cliente, restaurante e
--      dia). Serve só para contar "8 estudantes viram este restaurante hoje" (ideia 38). Apaga-se no dia seguinte.
--      Os restaurantes de demonstração têm vistas SIMULADAS (coluna nova em idas_de_demonstracao).
--   3. popularidade_dos_restaurantes(ids) passa a devolver também "vistas" (quantos estudantes viram hoje).
--   4. Tabela duelos: o duelo de pratos (ideia 23). Cada duelo é "este prato ganhou àquele". Só contas de cliente,
--      só pratos de hoje, no máximo 300 por cliente e por dia. vitorias_dos_pratos(ids) devolve só números.
--   5. A limpeza diária (limpar_idas_antigas) passa a apagar também as vistas antigas e os duelos com mais de 30 dias.
--
-- Regras de segurança (RLS):
--   - vistas e duelos: RLS ligada e SEM políticas. A app não lhes acede diretamente: só pelas funções
--     registar_vista, registar_duelo, popularidade_dos_restaurantes e vitorias_dos_pratos, que só devolvem números.
--   - As outras tabelas ficam iguais (a coluna "cor" segue as regras de sempre: só o dono altera o seu restaurante).
--
-- Como desfazer:
--   drop function public.registar_vista(uuid);
--   drop function public.registar_duelo(uuid, uuid);
--   drop function public.vitorias_dos_pratos(uuid[]);
--   drop table public.vistas;
--   drop table public.duelos;
--   alter table public.restaurantes drop column cor;
--   alter table public.idas_de_demonstracao drop column vistas;
--   e voltar a criar popularidade_dos_restaurantes, simular_idas_de_demonstracao e limpar_idas_antigas como
--   estão em 2026-11-25-ranking-dos-estudantes.sql.
-- =============================================================================

-- 1. A cor do restaurante (os nomes são os de CORES_DOS_RESTAURANTES em src/theme.js)
alter table public.restaurantes
  add column cor text check (cor in ('brasa', 'mar', 'matcha', 'uva', 'sol'));

-- 2. Quem viu cada restaurante hoje (só para contar)
create table public.vistas (
  cliente_id uuid not null references auth.users (id) on delete cascade,
  restaurante_id uuid not null references public.restaurantes (id) on delete cascade,
  dia date not null default ((now() at time zone 'Europe/Lisbon')::date),
  primary key (cliente_id, restaurante_id, dia)
);
create index vistas_por_restaurante on public.vistas (restaurante_id, dia);
alter table public.vistas enable row level security; -- sem políticas: só as funções lhe mexem
revoke all on table public.vistas from anon, authenticated;

alter table public.idas_de_demonstracao add column vistas integer not null default 0 check (vistas >= 0);

-- 4. Os duelos de pratos
create table public.duelos (
  id bigint generated always as identity primary key,
  cliente_id uuid not null references auth.users (id) on delete cascade,
  dia date not null default ((now() at time zone 'Europe/Lisbon')::date),
  vencedor uuid not null references public.pratos (id) on delete cascade,
  perdedor uuid not null references public.pratos (id) on delete cascade,
  criado_em timestamptz not null default now(),
  check (vencedor <> perdedor),
  unique (cliente_id, dia, vencedor, perdedor) -- o mesmo duelo só conta uma vez por cliente e por dia
);
create index duelos_por_vencedor on public.duelos (vencedor, dia);
create index duelos_por_perdedor on public.duelos (perdedor, dia);
alter table public.duelos enable row level security; -- sem políticas: só as funções lhe mexem
revoke all on table public.duelos from anon, authenticated;

-- A app regista que este cliente abriu a página do restaurante hoje (repetir não conta duas vezes).
create or replace function public.registar_vista(restaurante uuid)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into public.vistas (cliente_id, restaurante_id)
  select (select auth.uid()), r.id
  from public.restaurantes r
  where r.id = restaurante
    and exists (select 1 from public.perfis p where p.id = (select auth.uid()) and p.tipo = 'cliente')
  on conflict do nothing;
$$;

-- A app regista um duelo: "vencedor" ganhou a "perdedor". Só contas de cliente e só pratos de hoje.
create or replace function public.registar_duelo(vencedor uuid, perdedor uuid)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into public.duelos (cliente_id, vencedor, perdedor)
  select (select auth.uid()), vencedor, perdedor
  where vencedor <> perdedor
    and exists (select 1 from public.perfis p where p.id = (select auth.uid()) and p.tipo = 'cliente')
    and (
      select count(*) from public.pratos pr join public.menus m on m.id = pr.menu_id
      where pr.id in (vencedor, perdedor) and m.dia = (now() at time zone 'Europe/Lisbon')::date
    ) = 2
    and (
      select count(*) from public.duelos d
      where d.cliente_id = (select auth.uid()) and d.dia = (now() at time zone 'Europe/Lisbon')::date
    ) < 300
  on conflict do nothing;
$$;

-- Quantos duelos ganhou e quantos fez cada prato hoje (só números, nunca quem votou)
create or replace function public.vitorias_dos_pratos(ids uuid[])
returns table (prato_id uuid, vitorias integer, duelos integer)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p.id,
         count(*) filter (where d.vencedor = p.id)::integer,
         count(*)::integer
  from unnest(ids) as p(id)
  join public.duelos d on (d.vencedor = p.id or d.perdedor = p.id) and d.dia = (now() at time zone 'Europe/Lisbon')::date
  where cardinality(ids) <= 500
  group by p.id;
$$;

-- 3. A popularidade passa a dizer também quantos estudantes viram hoje (muda o que devolve: é preciso recriá-la)
drop function public.popularidade_dos_restaurantes(uuid[]);
create function public.popularidade_dos_restaurantes(ids uuid[])
returns table (restaurante_id uuid, hoje integer, semana integer, vistas integer)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with contas as (
    select i.restaurante_id, i.dia, count(*)::integer as quantas, 0 as vistas
    from public.idas i
    where i.restaurante_id = any (ids) and i.dia > (now() at time zone 'Europe/Lisbon')::date - 7
    group by i.restaurante_id, i.dia
    union all
    select v.restaurante_id, v.dia, 0, count(*)::integer
    from public.vistas v
    where v.restaurante_id = any (ids) and v.dia = (now() at time zone 'Europe/Lisbon')::date
    group by v.restaurante_id, v.dia
    union all
    select d.restaurante_id, d.dia, d.quantas, d.vistas
    from public.idas_de_demonstracao d
    where d.restaurante_id = any (ids) and d.dia > (now() at time zone 'Europe/Lisbon')::date - 7
  )
  select c.restaurante_id,
         coalesce(sum(c.quantas) filter (where c.dia = (now() at time zone 'Europe/Lisbon')::date), 0)::integer,
         sum(c.quantas)::integer,
         coalesce(sum(c.vistas) filter (where c.dia = (now() at time zone 'Europe/Lisbon')::date), 0)::integer
  from contas c
  where cardinality(ids) <= 500
  group by c.restaurante_id;
$$;

-- As vistas simuladas da demonstração: cerca de três vezes as idas, mais um pouco de acaso por dia.
create or replace function public.simular_idas_de_demonstracao()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  hoje date := (now() at time zone 'Europe/Lisbon')::date;
  dia_a_preencher date;
  inseridas integer := 0;
  agora integer;
begin
  for dia_a_preencher in select generate_series(hoje - 6, hoje, interval '1 day')::date loop
    insert into public.idas_de_demonstracao (restaurante_id, dia, quantas, vistas)
    select r.id,
           dia_a_preencher,
           q.quantas,
           q.quantas * 3 + (abs(hashtext(r.id::text || dia_a_preencher::text || 'vistas')) % 7)
    from public.restaurantes r
    join auth.users u on u.id = r.dono_id
    cross join lateral (
      select greatest(0, (abs(hashtext(r.id::text)) % 9) + 2 + (abs(hashtext(r.id::text || dia_a_preencher::text)) % 6)
                         - case when extract(isodow from dia_a_preencher) >= 6 then 5 else 0 end) as quantas
    ) q
    where u.email like 'demo-%@emmmenta-demo.pt'
    on conflict (restaurante_id, dia) do nothing;
    get diagnostics agora = row_count;
    inseridas := inseridas + agora;
  end loop;
  return inseridas;
end;
$$;

-- os dias que já estavam simulados ficam com vistas também
update public.idas_de_demonstracao
set vistas = quantas * 3 + (abs(hashtext(restaurante_id::text || dia::text || 'vistas')) % 7)
where vistas = 0;

-- 5. Limpeza diária: as vistas só interessam no próprio dia; idas e duelos ficam 30 dias
create or replace function public.limpar_idas_antigas()
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  delete from public.idas where dia < (now() at time zone 'Europe/Lisbon')::date - 30;
  delete from public.idas_de_demonstracao where dia < (now() at time zone 'Europe/Lisbon')::date - 30;
  delete from public.vistas where dia < (now() at time zone 'Europe/Lisbon')::date - 1;
  delete from public.duelos where dia < (now() at time zone 'Europe/Lisbon')::date - 30;
$$;

-- Permissões: a app (com sessão) regista vistas e duelos e lê as contagens; mais ninguém
revoke execute on function public.registar_vista(uuid) from public, anon;
revoke execute on function public.registar_duelo(uuid, uuid) from public, anon;
revoke execute on function public.vitorias_dos_pratos(uuid[]) from public, anon;
revoke execute on function public.popularidade_dos_restaurantes(uuid[]) from public, anon;
grant execute on function public.registar_vista(uuid) to authenticated;
grant execute on function public.registar_duelo(uuid, uuid) to authenticated;
grant execute on function public.vitorias_dos_pratos(uuid[]) to authenticated;
grant execute on function public.popularidade_dos_restaurantes(uuid[]) to authenticated;
revoke execute on function public.simular_idas_de_demonstracao() from public, anon, authenticated;
revoke execute on function public.limpar_idas_antigas() from public, anon, authenticated;

-- Avisos do Supabase que são de propósito (como no ranking): "RLS Enabled No Policy" em vistas e duelos, e
-- "SECURITY DEFINER" nas funções que a app chama: têm de ver as linhas de todos para as contar, mas só devolvem números.
