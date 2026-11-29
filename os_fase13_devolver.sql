-- ============================================================
--  Fase 13 — devolver item da OS para reapresentar na próxima.
--  - os_itens.status_execucao ganha o valor 'devolvido' (não
--    executado, mas sai da OS: não segura a OS em aberto).
--  - A solicitação de origem volta para 'aberta' (entra de novo
--    em Solicitações/Emitir). Item sem solicitação de origem
--    (importado do histórico) vira uma solicitação nova.
--  - os_solicitacoes.reapresentacoes conta quantas vezes voltou.
--  - os_dar_baixa passa a considerar 'devolvido' como resolvido
--    no cálculo de OS concluída.
--  Rode DEPOIS do os_fase12_manejo.sql. Idempotente.
-- ============================================================
alter table public.os_solicitacoes add column if not exists reapresentacoes integer default 0;

-- Recalcula o status da OS: concluída quando nada mais está em aberto.
create or replace function public._os_recalc_status(p_os uuid) returns void
language sql security definer set search_path = public as $$
  update public.os_documentos d
     set status = case when not exists (
           select 1 from public.os_itens i
            where i.os_id = p_os
              and coalesce(i.status_execucao,'aberto') not in ('executado','devolvido')
         ) then 'concluida' else 'emitida' end
   where d.id = p_os;
$$;

-- Baixa: mesma da fase 11, só troca o recálculo do status da OS.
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
  perform public._os_recalc_status(v_os);
end $$;

-- Devolver: tira o item da OS e reapresenta a solicitação.
create or replace function public.os_devolver_item(
  p_item   uuid,
  p_motivo text default null
) returns uuid   -- id da solicitação reaberta/criada
language plpgsql security definer set search_path = public as $$
declare
  it public.os_itens%rowtype;
  v_sol uuid;
begin
  if not public.is_autorizado() then
    raise exception 'Usuário não autorizado.';
  end if;

  select * into it from public.os_itens where id = p_item;
  if not found then raise exception 'Item não encontrado.'; end if;
  if it.status_execucao = 'executado' then
    raise exception 'Item já executado — reabra antes de devolver.';
  end if;
  if it.status_execucao = 'devolvido' then
    raise exception 'Item já foi devolvido.';
  end if;

  v_sol := it.solicitacao_id;
  if v_sol is not null and exists (select 1 from public.os_solicitacoes where id = v_sol) then
    update public.os_solicitacoes
       set status = 'aberta',
           arquivado = false,
           executado = false, data_execucao = null, obs_execucao = null,
           reapresentacoes = coalesce(reapresentacoes, 0) + 1
     where id = v_sol;
  else
    insert into public.os_solicitacoes (
      n_processo, endereco, data_entrada, ponto_referencia, trabalho, tipo_servico,
      prioridade, pendente, lat, lng, geo_status, bairro, foto_ref_url, fotos_ref,
      qtd_corte, qtd_poda, manejo, status, origem, reapresentacoes)
    values (
      it.n_processo, it.endereco, it.data_entrada, it.ponto_referencia, it.trabalho, it.tipo_servico,
      it.prioridade, it.pendente, it.lat, it.lng, it.geo_status, it.bairro, it.foto_ref_url, it.fotos_ref,
      it.qtd_corte, it.qtd_poda, it.manejo, 'aberta', 'devolvida', 1)
    returning id into v_sol;
  end if;

  update public.os_itens
     set status_execucao = 'devolvido',
         data_execucao   = null,
         obs_execucao    = coalesce(nullif(trim(p_motivo), ''), 'Devolvido para a próxima OS'),
         executado_por   = (auth.jwt() ->> 'email'),
         solicitacao_id  = v_sol
   where id = p_item;

  perform public._os_recalc_status(it.os_id);
  return v_sol;
end $$;

grant execute on function public.os_dar_baixa(uuid, text, date, text, text, integer, integer) to authenticated;
grant execute on function public.os_devolver_item(uuid, text) to authenticated;
