/* ================================================================
   EMITIR OS — PDF de item isolado (para a empresa de corte e poda).
   Gera no próprio navegador (jsPDF, carregado só quando usado):
   dados da solicitação, link do mapa, fotos de referência e um
   bloco de execução para a equipe preencher.
   ================================================================ */

const JSPDF_URL = 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js';
let _jspdfProm = null;
function carregarJsPDF() {
  if (window.jspdf) return Promise.resolve(window.jspdf);
  if (!_jspdfProm) {
    _jspdfProm = new Promise((ok, falha) => {
      const sc = document.createElement('script');
      sc.src = JSPDF_URL;
      sc.onload = () => ok(window.jspdf);
      sc.onerror = () => { _jspdfProm = null; falha(new Error('Não carregou o gerador de PDF (sem internet?).')); };
      document.head.appendChild(sc);
    });
  }
  return _jspdfProm;
}

/* Foto (URL) → JPEG reduzido para caber leve no PDF. */
async function fotoParaJpeg(url, maxLado) {
  const resp = await fetch(url, { mode: 'cors' });
  if (!resp.ok) throw new Error('HTTP ' + resp.status);
  const bmp = await createImageBitmap(await resp.blob());
  const fator = Math.min(1, (maxLado || 1400) / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = Math.round(bmp.width * fator); cv.height = Math.round(bmp.height * fator);
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  return { data: cv.toDataURL('image/jpeg', 0.82), w: cv.width, h: cv.height };
}

function _dataBR(iso) { return iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : ''; }
function _slug(t) {
  return String(t || 'item').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'item';
}

let _pdfAtual = null;   // { blob, nome, id }

async function gerarPdfIsolado(s) {
  if (!s) return;
  showToast('Gerando PDF…', 'info');
  try {
    const { jsPDF } = await carregarJsPDF();
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const W = 210, M = 14, CW = W - 2 * M;
    const VERDE = [30, 122, 70], CINZA = [91, 107, 96], LINHA = [216, 224, 213];
    let y = 0;

    const novaPaginaSePreciso = h => { if (y + h > 282) { doc.addPage(); y = 16; } };

    // ── Cabeçalho ──
    doc.setFillColor(...VERDE); doc.rect(0, 0, W, 26, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(15);
    doc.text('ORDEM DE SERVIÇO — ITEM ISOLADO', M, 12);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
    doc.text('SMMA Campo Largo · ' + (s.tipo_servico || 'Serviço'), M, 19);
    doc.text('Emitido em ' + new Date().toLocaleDateString('pt-BR'), W - M, 19, { align: 'right' });
    y = 34;

    // ── Dados ──
    const qtd = (() => {
      const p = [];
      if (s.qtd_corte != null && s.manejo !== 'poda') p.push(s.qtd_corte + ' a cortar');
      if (s.qtd_poda != null && s.manejo !== 'corte') p.push(s.qtd_poda + ' a podar');
      return p.join(' · ');
    })();
    const campos = [
      ['Processo', s.n_processo],
      ['Data de entrada', _dataBR(s.data_entrada)],
      ['Endereço', s.endereco],
      ['Bairro', s.bairro],
      ['Ponto de referência', s.ponto_referencia],
      ['Trabalho a ser realizado', s.trabalho],
      ['Manejo', (typeof MANEJO_ROT !== 'undefined' && MANEJO_ROT[s.manejo]) || ''],
      ['Árvores', qtd],
      ['Prioridade', s.prioridade != null ? String(s.prioridade) : '']
    ].filter(c => c[1] != null && String(c[1]).trim() !== '');

    const LW = 46, VX = M + LW + 3, VW = CW - LW - 5;
    doc.setFontSize(10.5);
    campos.forEach(([rot, val]) => {
      const linhas = doc.splitTextToSize(String(val), VW);
      const h = Math.max(8, linhas.length * 5 + 3);
      novaPaginaSePreciso(h);
      doc.setDrawColor(...LINHA); doc.line(M, y + h, M + CW, y + h);
      doc.setFont('helvetica', 'bold'); doc.setTextColor(...CINZA);
      doc.text(rot, M, y + 5.5);
      doc.setFont('helvetica', 'normal'); doc.setTextColor(20, 30, 25);
      doc.text(linhas, VX, y + 5.5);
      y += h;
    });

    // Localização com link clicável
    if (s.lat != null && s.lng != null) {
      novaPaginaSePreciso(9);
      const link = 'https://www.google.com/maps?q=' + s.lat + ',' + s.lng;
      doc.setFont('helvetica', 'bold'); doc.setTextColor(...CINZA);
      doc.text('Localização', M, y + 5.5);
      doc.setFont('helvetica', 'normal'); doc.setTextColor(...VERDE);
      doc.textWithLink(Number(s.lat).toFixed(6) + ', ' + Number(s.lng).toFixed(6) + '  (abrir no Google Maps)', VX, y + 5.5, { url: link });
      doc.setDrawColor(...LINHA); doc.line(M, y + 8, M + CW, y + 8);
      y += 8;
    }

    // ── Bloco de execução (para a equipe preencher) ──
    y += 6; novaPaginaSePreciso(44);
    doc.setDrawColor(...VERDE); doc.setLineWidth(0.4);
    doc.roundedRect(M, y, CW, 40, 2, 2);
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...VERDE); doc.setFontSize(10.5);
    doc.text('Execução (preencher pela equipe)', M + 4, y + 7);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(20, 30, 25); doc.setFontSize(10);
    doc.text('Data: ____/____/________', M + 4, y + 16);
    doc.text('Responsável: ______________________________', M + 70, y + 16);
    doc.text('Árvores cortadas: ______', M + 4, y + 25);
    doc.text('Árvores podadas: ______', M + 70, y + 25);
    doc.text('Observação: ' + '_'.repeat(78), M + 4, y + 34);
    doc.setLineWidth(0.2);
    y += 48;

    // ── Fotos de referência ──
    const urls = (typeof fotosDe === 'function') ? fotosDe(s) : (s.foto_ref_url ? [s.foto_ref_url] : []);
    let falhas = 0;
    if (urls.length) {
      novaPaginaSePreciso(12);
      doc.setFont('helvetica', 'bold'); doc.setTextColor(...CINZA); doc.setFontSize(10.5);
      doc.text('Fotos de referência', M, y + 4); y += 8;
      const BW = (CW - 6) / 2, BH = 70;
      let col = 0;
      for (const u of urls) {
        let img;
        try { img = await fotoParaJpeg(u); } catch (e) { falhas++; continue; }
        if (col === 0) novaPaginaSePreciso(BH + 4);
        const k = Math.min(BW / img.w, BH / img.h);
        const w = img.w * k, h = img.h * k;
        const x0 = M + col * (BW + 6) + (BW - w) / 2;
        doc.addImage(img.data, 'JPEG', x0, y + (BH - h) / 2, w, h);
        col = (col + 1) % 2;
        if (col === 0) y += BH + 4;
      }
      if (col !== 0) y += BH + 4;
    }

    // ── Rodapé com página ──
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      doc.setPage(i);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...CINZA);
      doc.text('Página ' + i + ' de ' + n, W - M, 291, { align: 'right' });
      doc.text(String(s.endereco || '').slice(0, 90), M, 291);
    }

    const nome = 'OS-isolado_' + _slug(s.n_processo || s.endereco) + '.pdf';
    _pdfAtual = { blob: doc.output('blob'), nome, id: s.id };
    mostrarPdfPronto(s, falhas);
  } catch (e) {
    showToast('Erro ao gerar PDF: ' + e.message, 'error');
  }
}

function mostrarPdfPronto(s, falhas) {
  const podeCompartilhar = !!(navigator.canShare && _pdfAtual &&
    navigator.canShare({ files: [new File([_pdfAtual.blob], _pdfAtual.nome, { type: 'application/pdf' })] }));
  abrirModal(`
    <h2>PDF pronto</h2>
    <p><b>${esc(s.endereco)}</b></p>
    <p class="hint">${esc(_pdfAtual.nome)}${falhas ? ` · ${falhas} foto(s) não puderam ser incluídas` : ''}</p>
    <p class="hint">Mande para a empresa de corte e poda. Depois de enviar, marque como enviado: a solicitação sai da lista e passa a aparecer em Baixa → Isolados.</p>
    <div class="btn-row">
      <button class="btn" onclick="baixarPdfAtual()">⬇ Baixar PDF</button>
      ${podeCompartilhar ? '<button class="btn secondary" onclick="compartilharPdfAtual()">Compartilhar…</button>' : ''}
      <button class="btn secondary" onclick="abrirPdfAtual()">Abrir</button>
      <button class="btn secondary" onclick="marcarWhatsappEnviado('${s.id}')">Marcar como enviado (isolado) ✓</button>
      <button class="btn secondary" onclick="fecharModal()">Fechar</button>
    </div>`);
}

function baixarPdfAtual() {
  if (!_pdfAtual) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(_pdfAtual.blob);
  a.download = _pdfAtual.nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function abrirPdfAtual() {
  if (!_pdfAtual) return;
  window.open(URL.createObjectURL(_pdfAtual.blob), '_blank', 'noopener');
}
async function compartilharPdfAtual() {
  if (!_pdfAtual) return;
  try {
    await navigator.share({ files: [new File([_pdfAtual.blob], _pdfAtual.nome, { type: 'application/pdf' })], title: _pdfAtual.nome });
  } catch (e) { if (e.name !== 'AbortError') baixarPdfAtual(); }
}
