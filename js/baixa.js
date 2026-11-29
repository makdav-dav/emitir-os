/* ================================================================
   EMITIR OS — Fase 6: baixa / execução dos itens da OS.
   - Baixa rápida no próprio card (obs opcional + ✓), sem foto.
   - Modal completo para registrar foto do serviço + data + obs.
   Usa a RPC os_dar_baixa (RLS segura). Funciona no PC e no celular.
   ================================================================ */

let _bxItens = {};   // id → item (cache p/ o modal)
let _bxLista = [];   // lista carregada (p/ busca client-side, sem refetch)
let _bxModo = 'itens'; // 'itens' | 'isolado'

function hojeISO() { return new Date().toISOString().slice(0, 10); }
function dataBR(iso) { return iso ? String(iso).split('-').reverse().join('/') : ''; }

/* Termo de busca atual (processo, endereço, referência, trabalho, tipo). */
function _bxTermo() { return (document.getElementById('bx-busca')?.value || '').trim().toLowerCase(); }
function _bxCasa(o, termo) {
  if (!termo) return true;
  const alvo = [o.n_processo, o.endereco, o.ponto_referencia, o.trabalho, o.tipo_servico]
    .map(x => String(x || '').toLowerCase()).join(' ');
  return alvo.includes(termo);
}
/* Reaplica a busca sobre o que já está carregado (sem ir ao banco a cada tecla). */
function filtrarBaixa() {
  const box = document.getElementById('bx-lista');
  if (!box) return;
  const termo = _bxTermo();
  const vis = _bxLista.filter(o => _bxCasa(o, termo));
  const cont = document.getElementById('bx-contador');
  const rotulo = _bxModo === 'isolado' ? 'isolado(s)' : 'item(ns)';
  if (cont) cont.textContent = `${vis.length}${termo ? ' de ' + _bxLista.length : ''} ${rotulo}`;
  if (!_bxLista.length) { box.innerHTML = '<p class="muted">Nenhum item com esse filtro.</p>'; return; }
  if (!vis.length) { box.innerHTML = '<p class="muted">Nada encontrado para “' + esc(termo) + '”.</p>'; return; }
  box.innerHTML = vis.map(_bxModo === 'isolado' ? cardIsolado : cardBaixa).join('');
}

async function renderBaixa() {
  const box = document.getElementById('bx-lista');
  if (!sessionValida()) { box.innerHTML = '<p class="muted">Conecte-se para ver os itens.</p>'; return; }
  box.innerHTML = '<p class="muted">Carregando…</p>';

  try {
    const sel = document.getElementById('bx-os');
    if (sel && sel.options.length <= 1) {
      const docs = await sbSelect('os_documentos', 'select=id,numero_formatado&order=criado_em.desc&limit=500') || [];
      sel.innerHTML = '<option value="">Todas as OS</option>' +
        docs.map(d => `<option value="${d.id}">OS ${esc(d.numero_formatado || d.id)}</option>`).join('');
    }
  } catch (e) { /* segue */ }

  const osSel = document.getElementById('bx-os').value;
  const stSel = document.getElementById('bx-status').value;
  if (stSel === 'isolado') return renderIsolados();
  _bxModo = 'itens';
  let q = 'select=*,os_documentos(numero_formatado)&order=os_id.asc,ordem.asc&limit=1000';
  if (osSel) q += '&os_id=eq.' + osSel;
  if (stSel) q += '&status_execucao=eq.' + stSel;

  try {
    const itens = await sbSelect('os_itens', q) || [];
    _bxItens = {};
    itens.forEach(i => _bxItens[i.id] = i);
    _bxLista = itens;
    filtrarBaixa();
  } catch (e) {
    box.innerHTML = '<p class="badge pendente">Erro: ' + esc(e.message) + '</p>';
  }
}

function cardBaixa(it) {
  const exec = it.status_execucao === 'executado';
  const numero = it.os_documentos?.numero_formatado || '';
  const thumb = it.foto_ref_url
    ? `<img class="bx-thumb" src="${esc(it.foto_ref_url)}" onclick="window.open('${esc(it.foto_ref_url)}','_blank')">`
    : `<div class="bx-thumb noimg">sem<br>foto</div>`;
  const prio = it.prioridade != null ? ` <span class="badge prio">⚡ ${esc(it.prioridade)}</span>` : '';

  // linha inferior: baixa rápida (aberto) ou resumo (executado)
  const devolvido = it.status_execucao === 'devolvido';
  let rodape;
  if (devolvido) {
    rodape = `<div class="bx-done">
      <span class="meta">↩ ${esc(it.obs_execucao || 'Devolvido para a próxima OS')} — já voltou para Solicitações.</span>
    </div>`;
  } else if (exec) {
    rodape = `<div class="bx-done">
      ${it.data_execucao ? '<span class="meta">✅ ' + dataBR(it.data_execucao) + '</span>' : ''}
      ${it.obs_execucao ? '<span class="meta">· ' + esc(it.obs_execucao) + '</span>' : ''}
      ${qtdTxt(it) ? '<span class="meta">· 🌳 ' + qtdTxt(it) + '</span>' : ''}
      ${it.foto_servico_url ? '<a href="' + esc(it.foto_servico_url) + '" target="_blank">foto</a>' : ''}
      <button class="btn secondary" onclick="adicionarFotoFechada('${it.id}')" title="Anexar foto mesmo com a OS fechada">📷 ${it.foto_servico_url ? 'Trocar foto' : 'Adicionar foto'}</button>
      <button class="btn secondary" onclick="abrirBaixa('${it.id}')">Ver / editar</button>
      <button class="btn danger" onclick="baixaRapida('${it.id}','aberto')">Reabrir</button>
    </div>`;
  } else {
    rodape = `<div class="bx-quick">
      <input id="obsq-${it.id}" class="bx-obs-quick" placeholder="observação (opcional)">
      ${camposQtd('bq', it.id, it, true)}
      <button class="btn" onclick="baixaRapida('${it.id}','executado')" title="marca executado hoje, sem foto">✓ Executado</button>
      <button class="btn secondary" onclick="abrirBaixa('${it.id}')" title="com foto e data">📷</button>
      <button class="btn secondary" onclick="abrirDevolver('${it.id}')" title="Não deu para fazer: volta para Solicitações e entra na próxima OS">↩ Devolver</button>
    </div>`;
  }

  return `<div class="card baixa-card">
    <div class="bx-row">
      ${thumb}
      <div class="bx-info">
        <b>${it.ordem ? it.ordem + '. ' : ''}${esc(it.endereco)}</b>${prio}
        <div class="meta">${esc(it.tipo_servico || '')}${numero ? ' · OS ' + esc(numero) : ''}</div>
        ${it.ponto_referencia ? '<div class="meta">Ref: ' + esc(it.ponto_referencia) + '</div>' : ''}
      </div>
      <span class="badge ${exec ? 'emitida' : devolvido ? 'pendente' : 'aberta'}">${exec ? '✅ executado' : devolvido ? '↩ devolvido' : 'em aberto'}</span>
    </div>
    ${rodape}
  </div>`;
}

/* Núcleo: dá baixa (com ou sem foto) via RPC. */
async function executarBaixa(id, status, opts) {
  opts = opts || {};
  let foto = null;
  if (status === 'executado' && opts.fotoFile) foto = await enviarFoto(opts.fotoFile, 'os-serv');
  const data = status === 'executado' ? (opts.data || hojeISO()) : null;
  const args = { p_item: id, p_status: status, p_data: data, p_foto: foto, p_obs: opts.obs || null };
  // só manda as quantidades quando informadas (a RPC mantém as atuais se vierem nulas)
  if (opts.qtd_corte != null) args.p_qtd_corte = opts.qtd_corte;
  if (opts.qtd_poda != null) args.p_qtd_poda = opts.qtd_poda;
  await sbRpc('os_dar_baixa', args);
}

/* Par de campos "árvores cortadas / podadas" (prefixo + id do item). */
/* Respeita o manejo marcado na solicitação: "só corte" não pede poda e vice-versa. */
function camposQtd(pref, id, r, compacto) {
  const v = x => (x != null ? esc(x) : '');
  const temC = r.manejo !== 'poda', temP = r.manejo !== 'corte';
  const rot = (typeof MANEJO_ROT !== 'undefined' && MANEJO_ROT[r.manejo]) ? MANEJO_ROT[r.manejo] + ' · ' : '';
  if (compacto) {
    return `<span class="bx-qtd" title="${esc(rot)}Árvores manejadas">🌳
      ${temC ? `<input id="${pref}c-${id}" type="number" min="0" step="1" inputmode="numeric" placeholder="corte" value="${v(r.qtd_corte)}">` : ''}
      ${temP ? `<input id="${pref}p-${id}" type="number" min="0" step="1" inputmode="numeric" placeholder="poda" value="${v(r.qtd_poda)}">` : ''}</span>`;
  }
  return `<div class="grid2">
    ${temC ? `<label class="field"><span>Árvores cortadas (qtd.)</span><input id="${pref}c-${id}" type="number" min="0" step="1" inputmode="numeric" value="${v(r.qtd_corte)}"></label>` : ''}
    ${temP ? `<label class="field"><span>Árvores podadas (qtd.)</span><input id="${pref}p-${id}" type="number" min="0" step="1" inputmode="numeric" value="${v(r.qtd_poda)}"></label>` : ''}
  </div>`;
}
function lerCamposQtd(pref, id) {
  return { qtd_corte: lerQtd(pref + 'c-' + id), qtd_poda: lerQtd(pref + 'p-' + id) };
}

/* Anexa (ou troca) a foto do serviço num item JÁ executado — mesmo com a OS
   fechada. Abre o seletor de imagem direto; mantém data e observação atuais,
   sem reabrir o item. */
function adicionarFotoFechada(id) {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = 'image/*';
  inp.onchange = async () => {
    const f = inp.files && inp.files[0];
    if (!f) return;
    const it = _bxItens[id] || {};
    try {
      showToast('Enviando foto…', 'info');
      // status segue 'executado' (não reabre); preserva data/obs já registradas
      await executarBaixa(id, 'executado', {
        fotoFile: f,
        data: it.data_execucao || hojeISO(),
        obs: it.obs_execucao || null,
        qtd_corte: it.qtd_corte, qtd_poda: it.qtd_poda
      });
      showToast('Foto anexada.', 'success');
      renderBaixa();
    } catch (e) { showToast('Erro: ' + e.message, 'error'); }
  };
  inp.click();
}

/* Baixa rápida direto do card (sem modal, sem foto). */
async function baixaRapida(id, status) {
  try {
    const inp = document.getElementById('obsq-' + id);
    const obs = inp ? inp.value.trim() : '';
    await executarBaixa(id, status, { obs, ...lerCamposQtd('bq', id) });
    showToast(status === 'executado' ? 'Baixa registrada.' : 'Item reaberto.', 'success');
    renderBaixa();
    if (typeof atualizarStats === 'function') atualizarStats();
  } catch (e) { showToast('Erro: ' + e.message, 'error'); }
}

/* ── Devolver: não deu para executar a tempo → volta para Solicitações
   e é reapresentado na próxima OS. iso = item isolado (WhatsApp). ── */
function abrirDevolver(id, iso) {
  const r = iso ? _bxIso[id] : _bxItens[id];
  if (!r) return;
  abrirModal(`
    <h2>Devolver para a próxima OS</h2>
    <p><b>${esc(r.endereco)}</b></p>
    <p class="hint">${iso ? 'O item isolado' : 'O item sai desta OS (não conta como executado nem segura a OS em aberto) e a solicitação'} volta para <b>Solicitações</b>, pronta para entrar na próxima OS.</p>
    <label class="field"><span>Motivo (opcional)</span>
      <input id="dv-motivo" placeholder="ex.: não deu tempo, chuva, sem acesso ao local"></label>
    <div class="btn-row">
      <button class="btn" id="dv-ok" onclick="confirmarDevolver('${id}', ${iso ? 'true' : 'false'})">↩ Devolver</button>
      <button class="btn secondary" onclick="fecharModal()">Cancelar</button>
    </div>`);
}
async function confirmarDevolver(id, iso) {
  const btn = document.getElementById('dv-ok');
  if (btn) btn.disabled = true;
  const motivo = ((document.getElementById('dv-motivo') || {}).value || '').trim();
  try {
    if (iso) {
      const s = _bxIso[id] || {};
      await sbUpdate('os_solicitacoes', { id: 'eq.' + id }, {
        status: 'aberta', executado: false, data_execucao: null,
        obs_execucao: motivo ? 'Devolvido: ' + motivo : null,
        reapresentacoes: (Number(s.reapresentacoes) || 0) + 1
      });
    } else {
      await sbRpc('os_devolver_item', { p_item: id, p_motivo: motivo || null });
    }
    fecharModal();
    showToast('Devolvido — já está em Solicitações para a próxima OS.', 'success');
    renderBaixa();
    if (typeof atualizarStats === 'function') atualizarStats();
  } catch (e) {
    showToast('Erro: ' + e.message, 'error');
    if (btn) btn.disabled = false;
  }
}

/* ── Itens isolados (enviados por WhatsApp, fora da OS) ── */
let _bxIso = {};
async function renderIsolados() {
  const box = document.getElementById('bx-lista');
  box.innerHTML = '<p class="muted">Carregando…</p>';
  _bxModo = 'isolado';
  try {
    const rows = await sbSelect('os_solicitacoes', "select=*&status=eq.whatsapp&order=criado_em.desc&limit=1000") || [];
    _bxIso = {}; rows.forEach(r => _bxIso[r.id] = r);
    _bxLista = rows;
    if (!rows.length) { document.getElementById('bx-contador').textContent = '0 isolado(s)'; box.innerHTML = '<p class="muted">Nenhum item isolado (enviado por WhatsApp) ainda.</p>'; return; }
    filtrarBaixa();
  } catch (e) { box.innerHTML = '<p class="badge pendente">Erro: ' + esc(e.message) + '</p>'; }
}
function cardIsolado(s) {
  const done = !!s.executado;
  const prio = s.prioridade != null ? ` <span class="badge prio">⚡ ${esc(s.prioridade)}</span>` : '';
  const btnFoto = `<button class="btn secondary" onclick="adicionarFotoIsolado('${s.id}')" title="Anexar foto do serviço">📷 ${s.foto_servico_url ? 'Trocar foto' : 'Adicionar foto'}</button>`;
  let rodape;
  if (done) {
    rodape = `<div class="bx-done">
      ${s.data_execucao ? '<span class="meta">✅ ' + dataBR(s.data_execucao) + '</span>' : '<span class="meta">✅ executado</span>'}
      ${s.obs_execucao ? '<span class="meta">· ' + esc(s.obs_execucao) + '</span>' : ''}
      ${s.foto_servico_url ? '<a href="' + esc(s.foto_servico_url) + '" target="_blank">foto</a>' : ''}
      ${camposQtd('bi', s.id, s, true)}
      <button class="btn secondary" onclick="salvarQtdIsolado('${s.id}')" title="Salvar a quantidade de árvores">Salvar qtd.</button>
      ${btnFoto}
      <button class="btn danger" onclick="baixaIsolado('${s.id}','aberto')">Reabrir</button>
    </div>`;
  } else {
    rodape = `<div class="bx-quick">
      <input id="obsi-${s.id}" class="bx-obs-quick" placeholder="observação (opcional)">
      ${camposQtd('bi', s.id, s, true)}
      <button class="btn" onclick="baixaIsolado('${s.id}','executado')">✓ Executado</button>
      ${btnFoto}
      <button class="btn secondary" onclick="abrirDevolver('${s.id}', true)" title="Não deu para fazer: volta para Solicitações e entra na próxima OS">↩ Devolver</button>
    </div>`;
  }
  return `<div class="card baixa-card">
    <div class="bx-row">
      <div class="bx-info">
        <b>${esc(s.endereco)}</b>${prio}
        <div class="meta">${esc(s.tipo_servico || '')}${s.n_processo ? ' · proc. ' + esc(s.n_processo) : ''}${s.trabalho ? ' · ' + esc(s.trabalho) : ''}</div>
      </div>
      <span class="badge whatsapp">📱 isolado</span>
    </div>
    ${rodape}
  </div>`;
}
/* Anexa/troca a foto do serviço num item isolado (WhatsApp), em qualquer
   estado — abre o seletor direto e grava só a foto, preservando o resto. */
function adicionarFotoIsolado(id) {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = 'image/*';
  inp.onchange = async () => {
    const f = inp.files && inp.files[0];
    if (!f) return;
    try {
      showToast('Enviando foto…', 'info');
      const url = await enviarFoto(f, 'os-serv');
      await sbUpdate('os_solicitacoes', { id: 'eq.' + id }, { foto_servico_url: url });
      showToast('Foto anexada.', 'success');
      renderIsolados();
    } catch (e) { showToast('Erro: ' + e.message, 'error'); }
  };
  inp.click();
}

async function baixaIsolado(id, status) {
  try {
    const done = status === 'executado';
    const inp = document.getElementById('obsi-' + id);
    const patch = done
      ? { executado: true, data_execucao: hojeISO(), obs_execucao: (inp && inp.value.trim()) || null, ...lerCamposQtd('bi', id) }
      : { executado: false, data_execucao: null, obs_execucao: null };
    await sbUpdate('os_solicitacoes', { id: 'eq.' + id }, patch);
    showToast(done ? 'Baixa registrada.' : 'Item reaberto.', 'success');
    renderIsolados();
  } catch (e) { showToast('Erro: ' + e.message, 'error'); }
}

async function salvarQtdIsolado(id) {
  try {
    await sbUpdate('os_solicitacoes', { id: 'eq.' + id }, lerCamposQtd('bi', id));
    showToast('Quantidade salva.', 'success');
    renderIsolados();
  } catch (e) { showToast('Erro: ' + e.message, 'error'); }
}

/* Modal completo (foto + data + obs). */
function abrirBaixa(id) {
  const it = _bxItens[id];
  if (!it) return;
  const exec = it.status_execucao === 'executado';
  const refs = fotosDe(it);
  const refImg = refs.length ? `<div class="hint">Referência do local${refs.length > 1 ? ` (${refs.length} fotos)` : ''}:</div>
    <div class="fotos-grid">${refs.map(u => `<a class="foto-th" href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="foto"></a>`).join('')}</div>` : '';
  const servImg = it.foto_servico_url ? `<div class="hint">Foto do serviço atual:</div><img src="${esc(it.foto_servico_url)}" style="max-width:100%;border-radius:8px;margin:4px 0">` : '';
  abrirModal(`
    <h2>Baixa — ${esc(it.endereco)}</h2>
    <p class="meta">${esc(it.tipo_servico || '')}${it.trabalho ? ' · ' + esc(it.trabalho) : ''}</p>
    ${refImg}
    <label class="field"><span>Data de execução</span>
      <input type="date" id="bx-data" value="${it.data_execucao || hojeISO()}"></label>
    <label class="field"><span>Observação</span>
      <textarea id="bx-obs" rows="2" placeholder="ex.: feito parcial, faltou acesso, etc.">${esc(it.obs_execucao || '')}</textarea></label>
    ${camposQtd('bm', it.id, it, false)}
    <label class="field"><span>Foto do serviço executado</span>
      <input type="file" id="bx-foto" accept="image/*" capture="environment" onchange="previewBxFoto(this)"></label>
    <div id="bx-foto-prev"></div>
    ${servImg}
    <p class="hint" id="bx-status-msg"></p>
    <div class="btn-row">
      <button class="btn" id="bx-btn-exec" onclick="marcarBaixa('${it.id}','executado')">${exec ? 'Atualizar' : 'Marcar como executado'}</button>
      ${exec ? `<button class="btn danger" onclick="marcarBaixa('${it.id}','aberto')">Reabrir</button>` : ''}
      <button class="btn secondary" onclick="fecharModal()">Cancelar</button>
    </div>`);
}

function previewBxFoto(input) {
  const f = input.files && input.files[0];
  document.getElementById('bx-foto-prev').innerHTML = f
    ? `<img src="${URL.createObjectURL(f)}" style="max-width:100%;border-radius:8px;margin:4px 0">` : '';
}

async function marcarBaixa(id, status) {
  const btn = document.getElementById('bx-btn-exec');
  if (btn) btn.disabled = true;
  const msg = m => { const el = document.getElementById('bx-status-msg'); if (el) el.textContent = m; };
  try {
    const fInput = document.getElementById('bx-foto');
    const obs = (document.getElementById('bx-obs') || {}).value || '';
    const data = (document.getElementById('bx-data') || {}).value || '';
    if (status === 'executado' && fInput && fInput.files[0]) msg('Enviando foto…'); else msg('Salvando…');
    await executarBaixa(id, status, { fotoFile: fInput && fInput.files[0], data, obs: obs.trim(), ...lerCamposQtd('bm', id) });
    fecharModal();
    showToast(status === 'executado' ? 'Baixa registrada.' : 'Item reaberto.', 'success');
    renderBaixa();
    if (typeof atualizarStats === 'function') atualizarStats();
  } catch (e) {
    showToast('Erro: ' + e.message, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}
