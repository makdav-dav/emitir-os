-- ============================================================
--  Fase 12 — marcação do manejo nas solicitações de Poda/Corte.
--  - manejo: 'ambos' (corte e poda), 'corte' (só corte) ou
--    'poda' (só poda). Nulo = não informado (outros tipos).
--  - Copiado da solicitação para o item ao emitir a OS.
--  Rode DEPOIS do os_fase11_qtd_fotos.sql e ANTES de publicar o
--  código que usa a coluna. Idempotente.
-- ============================================================
alter table public.os_solicitacoes add column if not exists manejo text;
alter table public.os_itens        add column if not exists manejo text;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'os_solicitacoes_manejo_chk') then
    alter table public.os_solicitacoes add constraint os_solicitacoes_manejo_chk
      check (manejo is null or manejo in ('ambos','corte','poda'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'os_itens_manejo_chk') then
    alter table public.os_itens add constraint os_itens_manejo_chk
      check (manejo is null or manejo in ('ambos','corte','poda'));
  end if;
end $$;
