-- =============================================================================
-- Alteração à base de dados — pratos esgotados e "últimas doses" nos restaurantes de demonstração (1 dez 2026)
-- Estado: APLICADA a 1 dez 2026 (migração "esgotados_de_demonstracao"), depois do OK do Rodrigo.
-- =============================================================================
--
-- Porquê:
--   Os menus de demonstração são publicados sem nenhum prato esgotado, por isso quem abre a app nunca vê o lado
--   "frio" do design nem as "últimas doses" (RF04).
--
-- O que muda:
--   1. Função esgotar_pratos_de_demonstracao(janela): no menu de hoje de três restaurantes de demonstração marca o
--      prato principal mais caro: esgotado em O Pescador e na Horta da Luzia, "últimas doses" no Cantinho do Monte.
--      Só mexe em menus acabados de publicar (há menos de "janela", por omissão 2 horas) e que ainda não tenham
--      nenhum prato marcado: se alguém mudar os pratos à mão para experimentar, fica como a pessoa deixou.
--   2. Tarefa "esgotados-de-demonstracao": de hora a hora, ao minuto 7 (os menus são publicados ao minuto 5).
--
-- O que NÃO muda:
--   - As regras de segurança (RLS) ficam iguais e ligadas. A função corre com os direitos do dono da base de dados
--     (security definer), só mexe nos três restaurantes de demonstração, e os papéis anon e authenticated não a
--     podem chamar.
--   - Os restaurantes verdadeiros nunca são tocados.
--
-- Como desfazer:
--   select cron.unschedule('esgotados-de-demonstracao');
--   drop function public.esgotar_pratos_de_demonstracao(interval);
-- =============================================================================

create or replace function public.esgotar_pratos_de_demonstracao(janela interval default interval '2 hours')
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  hoje date := (now() at time zone 'Europe/Lisbon')::date;
  alvo record;
  prato uuid;
  mudados integer := 0;
begin
  for alvo in
    select m.id as menu, u.email as email
    from public.menus m
    join public.restaurantes r on r.id = m.restaurante_id
    join auth.users u on u.id = r.dono_id
    where m.dia = hoje
      and u.email in (
        'demo-o-pescador@emmmenta-demo.pt',
        'demo-horta-da-luzia@emmmenta-demo.pt',
        'demo-cantinho-do-monte@emmmenta-demo.pt'
      )
      -- já há algum prato marcado, ou o menu já não é recente: não se mexe
      and not exists (
        select 1 from public.pratos p
        where p.menu_id = m.id and (p.esgotado or p.ultimas_doses or p.criado_em < now() - janela)
      )
  loop
    select p.id into prato
    from public.pratos p
    where p.menu_id = alvo.menu and p.categoria in ('carne', 'peixe', 'vegetariano')
    order by p.preco desc, p.criado_em, p.nome
    limit 1;
    if prato is null then
      continue;
    end if;

    if alvo.email = 'demo-cantinho-do-monte@emmmenta-demo.pt' then
      update public.pratos set ultimas_doses = true where id = prato;
    else
      update public.pratos set esgotado = true where id = prato;
    end if;
    mudados := mudados + 1;
  end loop;

  return mudados;
end;
$$;

-- ninguém de fora a pode chamar (nem pela chave pública, nem com sessão iniciada)
revoke execute on function public.esgotar_pratos_de_demonstracao(interval) from public, anon, authenticated;

-- de hora a hora, ao minuto 7 (se a tarefa já existir, só muda o horário)
select cron.schedule('esgotados-de-demonstracao', '7 * * * *', $$select public.esgotar_pratos_de_demonstracao()$$);
