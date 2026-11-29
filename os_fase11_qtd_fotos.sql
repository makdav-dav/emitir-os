-- ============================================================
--  Fase 11 — quantidade de árvores manejadas + várias fotos.
--  - qtd_corte / qtd_poda: nº de árvores cortadas e podadas.
--    Preenchido na solicitação (previsto) e confirmado/corrigido
--    na baixa (executado). Copiado para o item ao emitir a OS.
--  - fotos_ref: lista (jsonb) de URLs das fotos de referência.
--    foto_ref_url continua sendo a 1ª foto (documento, WhatsApp,
--    miniatura da baixa) para não quebrar o que já existe.
--  - RPC os_dar_baixa ganha p_qtd_corte / p_qtd_poda (opcionais:
--    se vierem nulos, mantém o que já estava).
--  Rode DEPOIS do os_fase6b_obs.sql. Idempotente.
-- ============================================================
alter table public.os_solicitacoes add column if not exists qtd_corte integer;
alter table public.os_solicitacoes add column if not exists qtd_poda  integer;
alter table public.os_solicitacoes add column if not exists fotos_ref jsonb;
alter table public.os_itens        add column if not exists qtd_corte integer;
alter table public.os_itens        add column if not exists qtd_poda  integer;
alter table public.os_itens        add column if not exists fotos_ref jsonb;

-- registros antigos: a foto única vira a lista de 1 foto
update public.os_solicitacoes set fotos_ref = jsonb_build_array(foto_ref_url)
 where foto_ref_url is not null and fotos_ref is null;
update public.os_itens set fotos_ref = jsonb_build_array(foto_ref_url)
 where foto_ref_url is not null and fotos_ref is null;

-- Substitui a RPC pela versão com as quantidades (remove a assinatura anterior)
drop function if exists public.os_dar_baixa(uuid, text, date, text, text);

create or replace function public.os_dar_baixa(
  p_item      uuid,
  p_status    text,
  p_data      date    default null,
  p_foto      text    default null,
  p_obs       text    default null,
  p_qtd_corte integer default null,
  p_qtd_poda  integer default null
) returns void
language plpgsql security definer set search_path = public as $$
declare v_os uuid;
begin
  if not public.is_autorizado() then
    raise exception 'Usuário não autorizado.';
  end if;
  if p_status not in ('aberto','executado') then
    raise exception 'Status inválido: %', p_status;
  end if;
  if coalesce(p_qtd_corte, 0) < 0 or coalesce(p_qtd_poda, 0) < 0 then
    raise exception 'Quantidade de árvores não pode ser negativa.';
  end if;

  update public.os_itens
     set status_execucao  = p_status,
         data_execucao    = p_data,
         foto_servico_url = coalesce(p_foto, foto_servico_url),
         obs_execucao     = p_obs,
         qtd_corte        = coalesce(p_qtd_corte, qtd_corte),
         qtd_poda         = coalesce(p_qtd_poda, qtd_poda),
         executado_por    = case when p_status = 'executado' then (auth.jwt() ->> 'email') else null end
   where id = p_item
   returning os_id into v_os;

  if v_os is null then raise exception 'Item não encontrado.'; end if;

  update public.os_documentos d
     set status = case when not exists (
           select 1 from public.os_itens i
            where i.os_id = v_os and coalesce(i.status_execucao,'aberto') <> 'executado'
         ) then 'concluida' else 'emitida' end
   where d.id = v_os;
end $$;

grant execute on function public.os_dar_baixa(uuid, text, date, text, text, integer, integer) to authenticated;
