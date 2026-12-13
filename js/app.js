// ENCOMENDAS DA PADARIA — um app só para os dois celulares:
// o balcão cadastra o pedido em "Novo pedido"; a produção vê tudo em "Pedidos", separado por abas.
(() => {
'use strict';
const CFG = window.PADARIA_CONFIG || {};
const NUVEM = !!(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY && window.supabase);
const sb = NUVEM ? window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY) : null;
const VERSAO = '1.1';

// ---------------- utilidades ----------------
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const hojeISO = (soma = 0) => { const d = new Date(); d.setDate(d.getDate() + soma); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const dataCurta = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
function rotuloData(iso) {
  if (!iso) return 'Sem data';
  const dia = DIAS[new Date(iso + 'T12:00').getDay()];
  if (iso === hojeISO()) return `Hoje · ${dia} ${dataCurta(iso)}`;
  if (iso === hojeISO(1)) return `Amanhã · ${dia} ${dataCurta(iso)}`;
  if (iso === hojeISO(-1)) return `Ontem · ${dataCurta(iso)}`;
  return `${dia[0].toUpperCase() + dia.slice(1)} ${dataCurta(iso)}`;
}
const brl = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const numero = s => { const n = parseFloat(String(s ?? '').replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return isNaN(n) ? null : n; };
const local = (k, v) => v === undefined ? JSON.parse(localStorage.getItem('pad_' + k) ?? 'null') : localStorage.setItem('pad_' + k, JSON.stringify(v));
const hora = h => h ? String(h).slice(0, 5) : '';
const ROTULO_ST = { novo: 'a fazer', fazendo: 'fazendo', pronto: 'pronto' };
const EMOJIS = ['🥟', '🎂', '🍞', '🍮', '🍰', '🧁', '🍪', '🥐', '🍩', '🥧', '🍕', '🥪', '🍫', '🍬', '🧀', '🍗', '🥤', '☕', '🎉', '📦'];
const CORES = ['#e07a1f', '#c2185b', '#7b4fd6', '#1e88a8', '#2e9d5b', '#b8860b', '#d84343', '#5d6d7e'];
const CATS_PADRAO = [{ nome: 'Salgados', emoji: '🥟' }, { nome: 'Bolos e Pães', emoji: '🎂' }, { nome: 'Doces', emoji: '🍮' }];

// ---------------- banco: modo de teste (só neste navegador) ----------------
const dbLocal = {
  _ler() {
    let d = local('banco');
    if (!d) { d = { seqPed: 1, seqItem: 1, seqCat: 4, categorias: CATS_PADRAO.map((c, i) => ({ id: i + 1, ...c, ordem: i, ativa: true })), pedidos: [], itens: [] }; local('banco', d); }
    return d;
  },
  _gravar(d) { local('banco', d); },
  async sessao() { return { email: 'teste' }; },
  async entrar() { }, async sair() { },
  async categorias() { return this._ler().categorias; },
  async salvarCategoria(c) {
    const d = this._ler();
    if (c.id) Object.assign(d.categorias.find(x => x.id === c.id), c);
    else d.categorias.push({ ativa: true, ordem: d.categorias.length, ...c, id: d.seqCat++ });
    this._gravar(d);
  },
  async arquivarCategoria(id) { const d = this._ler(); d.categorias.find(x => x.id === id).ativa = false; this._gravar(d); },
  async pedidos() { const d = this._ler(); return d.pedidos.map(p => ({ ...p, itens: d.itens.filter(i => i.pedido_id === p.id) })); },
  async salvarPedido(p, itens) {
    const d = this._ler(); const agora = new Date().toISOString(); let id = p.id;
    if (id) Object.assign(d.pedidos.find(x => x.id === id), p, { updated_at: agora });
    else { id = d.seqPed++; d.pedidos.push({ status: 'aberto', ...p, id, created_at: agora }); }
    const manter = new Set(itens.filter(i => i.id).map(i => i.id));
    d.itens = d.itens.filter(i => i.pedido_id !== id || manter.has(i.id));
    for (const it of itens) {
      if (it.id) Object.assign(d.itens.find(x => x.id === it.id), it);
      else d.itens.push({ status: 'novo', ...it, id: d.seqItem++, pedido_id: id });
    }
    this._gravar(d); return id;
  },
  async statusItens(ids, status) { const d = this._ler(); d.itens.forEach(i => { if (ids.includes(i.id)) i.status = status; }); this._gravar(d); },
  async statusPedido(id, status) { const d = this._ler(); d.pedidos.find(p => p.id === id).status = status; this._gravar(d); },
  async excluirPedido(id) { const d = this._ler(); d.pedidos = d.pedidos.filter(p => p.id !== id); d.itens = d.itens.filter(i => i.pedido_id !== id); this._gravar(d); },
  ouvir(cb) { addEventListener('storage', e => { if (e.key === 'pad_banco') cb(); }); },
  async salvarAparelho() { }, async removerAparelho() { }, async notificar() { },
  async atendente() { return local('atendente') || { ligado: false, informacoes: '', horas_pausa: 4 }; },
  async salvarAtendente(c) { local('atendente', { ...(await this.atendente()), ...c }); },
  async pausadas() { return []; }, async reativar() { },
  async produtos() { return this._ler().produtos || []; },
  async relatorio(de, ate) { const d = this._ler(); return d.pedidos.filter(p => p.entrega_data >= de && p.entrega_data <= ate).map(p => ({ ...p, itens: d.itens.filter(i => i.pedido_id === p.id) })); },
  async salvarProduto(p) {
    const d = this._ler(); d.produtos = d.produtos || []; d.seqProd = d.seqProd || 1;
    if (p.id) Object.assign(d.produtos.find(x => x.id === p.id), p);
    else d.produtos.push({ disponivel: true, ordem: d.produtos.length, ...p, id: d.seqProd++ });
    this._gravar(d);
  },
  async apagarProduto(id) { const d = this._ler(); d.produtos = (d.produtos || []).filter(x => x.id !== id); this._gravar(d); },
  async disponibilidade(ids, disponivel) { const d = this._ler(); (d.produtos || []).forEach(p => { if (ids.includes(p.id)) p.disponivel = disponivel; }); this._gravar(d); },
};

// ---------------- banco: nuvem (Supabase) ----------------
const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
const dbNuvem = {
  async sessao() { return (await sb.auth.getSession()).data.session?.user || null; },
  async entrar(email, senha) { const { error } = await sb.auth.signInWithPassword({ email, password: senha }); if (error) throw new Error('E-mail ou senha incorretos.'); },
  async sair() { await sb.auth.signOut(); },
  async categorias() { return ok(await sb.from('categorias').select('*').order('ordem').order('id')); },
  async salvarCategoria(c) { const { id, ...r } = c; ok(await (id ? sb.from('categorias').update(r).eq('id', id) : sb.from('categorias').insert(r))); },
  async arquivarCategoria(id) { ok(await sb.from('categorias').update({ ativa: false }).eq('id', id)); },
  async pedidos() {
    return ok(await sb.from('pedidos').select('*, itens:itens_pedido(*)')
      .or(`status.eq.aberto,entrega_data.gte.${hojeISO(-30)}`).order('entrega_data').limit(2000));
  },
  async salvarPedido(p, itens) {
    const { id: _id, ...dados } = p; let id = p.id;
    if (id) ok(await sb.from('pedidos').update({ ...dados, updated_at: new Date().toISOString() }).eq('id', id));
    else id = ok(await sb.from('pedidos').insert(dados).select('id').single()).id;
    const manter = itens.filter(i => i.id).map(i => i.id);
    let apagar = sb.from('itens_pedido').delete().eq('pedido_id', id);
    if (manter.length) apagar = apagar.not('id', 'in', `(${manter.join(',')})`);
    ok(await apagar);
    for (const it of itens.filter(i => i.id)) {
      ok(await sb.from('itens_pedido').update({ categoria_id: it.categoria_id, descricao: it.descricao, quantidade: it.quantidade }).eq('id', it.id));
    }
    const novos = itens.filter(i => !i.id).map(i => ({ pedido_id: id, categoria_id: i.categoria_id, descricao: i.descricao, quantidade: i.quantidade }));
    if (novos.length) ok(await sb.from('itens_pedido').insert(novos));
    return id;
  },
  async statusItens(ids, status) { ok(await sb.from('itens_pedido').update({ status }).in('id', ids)); },
  async statusPedido(id, status) { ok(await sb.from('pedidos').update({ status, updated_at: new Date().toISOString() }).eq('id', id)); },
  async excluirPedido(id) { ok(await sb.from('pedidos').delete().eq('id', id)); },
  ouvir(cb) { sb.channel('padaria').on('postgres_changes', { event: '*', schema: 'public' }, () => cb()).subscribe(); },
  async salvarAparelho(a) { ok(await sb.from('push_aparelhos').upsert(a, { onConflict: 'endpoint' })); },
  async removerAparelho(endpoint) { ok(await sb.from('push_aparelhos').delete().eq('endpoint', endpoint)); },
  async notificar(pedido_id, tipo) {
    try { await sb.functions.invoke('notificar-pedido', { body: { pedido_id, tipo, endpoint_origem: await meuEndpoint() } }); }
    catch (e) { console.warn('aviso não enviado', e); }
  },
  async atendente() { return ok(await sb.from('atendente_config').select('*').eq('id', 1).maybeSingle()); },
  async salvarAtendente(c) { ok(await sb.from('atendente_config').update({ ...c, updated_at: new Date().toISOString() }).eq('id', 1)); },
  async pausadas() { return ok(await sb.from('wa_conversas').select('*').gt('pausado_ate', new Date().toISOString()).order('atualizado', { ascending: false })); },
  async reativar(tel) { ok(await sb.from('wa_conversas').update({ pausado_ate: null, motivo_pausa: null }).eq('telefone', tel)); },
  async produtos() { return ok(await sb.from('produtos').select('*').order('ordem').order('id')); },
  async relatorio(de, ate) { return ok(await sb.from('pedidos').select('*, itens:itens_pedido(*)').gte('entrega_data', de).lte('entrega_data', ate).order('entrega_data').limit(5000)); },
  async salvarProduto(p) { const { id, ...r } = p; ok(await (id ? sb.from('produtos').update(r).eq('id', id) : sb.from('produtos').insert(r))); },
  async apagarProduto(id) { ok(await sb.from('produtos').delete().eq('id', id)); },
  async disponibilidade(ids, disponivel) { ok(await sb.from('produtos').update({ disponivel }).in('id', ids)); },
};
const db = NUVEM ? dbNuvem : dbLocal;

// ---------------- estado ----------------
const E = {
  todasCats: [], cats: [], pedidos: [], produtos: [], offline: false,
  tela: local('tela') || 'pedidos', aba: local('aba') ?? 'todos', filtro: 'afazer', pAba: local('paba'), pGrupo: '', rPer: 'hoje',
  form: null, conhecidos: null, meus: new Set(), modalPedido: null,
};
const catPorId = id => E.todasCats.find(c => c.id === id) || { nome: 'Sem aba', emoji: '❔' };
const corCat = id => CORES[Math.max(0, E.todasCats.findIndex(c => c.id === id)) % CORES.length];

async function carregar(primeira) {
  try {
    const [cats, peds, prods] = await Promise.all([db.categorias(), db.pedidos(), db.produtos().catch(e => { console.warn('produtos', e); return E.produtos; })]);
    E.todasCats = cats; E.produtos = prods;
    E.cats = cats.filter(c => c.ativa).sort((a, b) => a.ordem - b.ordem || a.id - b.id);
    peds.forEach(p => p.itens.sort((a, b) => a.id - b.id));
    E.pedidos = peds; E.offline = false;
    if (E.conhecidos && !primeira) {
      const novos = peds.filter(p => !E.conhecidos.has(p.id) && !E.meus.has(p.id));
      if (novos.length) avisarNovo(novos);
    }
    E.conhecidos = new Set(peds.map(p => p.id));
  } catch (e) { console.error(e); E.offline = true; }
}
let tempo;
function recarregarDepois() {
  clearTimeout(tempo);
  tempo = setTimeout(async () => {
    await carregar();
    if (E.tela === 'pedidos' || E.tela === 'produtos' || E.tela === 'relatorio') desenhar();
    if (E.modalPedido) abrirPedido(E.modalPedido, true);
  }, 300);
}

// ---------------- avisos ----------------
function toast(msg, tipo = '') {
  const t = $('#toast'); t.textContent = msg; t.className = tipo; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 3500);
}
// Som de alarme de pedido novo: alto e com pelo menos 3 segundos.
let somCtx;
function audio() {
  if (!somCtx) somCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (somCtx.state === 'suspended') somCtx.resume();
  return somCtx;
}
// o celular só libera som depois do primeiro toque na tela: já deixa o som pronto nesse momento
document.addEventListener('pointerdown', () => { try { audio(); } catch (e) { } }, { once: true });
function bip(segundos = 3.6) {
  try {
    const a = audio(), t0 = a.currentTime + 0.05;
    // compressor: deixa o som o mais alto possível sem estourar
    const comp = a.createDynamicsCompressor();
    comp.threshold.value = -12; comp.knee.value = 0; comp.ratio.value = 20; comp.attack.value = 0.002; comp.release.value = 0.05;
    comp.connect(a.destination);
    // duas notas agudas alternando (tipo alarme), som bem audível na cozinha
    const passo = 0.18, n = Math.ceil(segundos / passo);
    for (let i = 0; i < n; i++) {
      const t = t0 + i * passo, o = a.createOscillator(), g = a.createGain();
      o.type = 'square'; o.frequency.value = i % 2 ? 1568 : 1175;
      o.connect(g); g.connect(comp);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(1, t + 0.01);
      g.gain.setValueAtTime(1, t + passo - 0.03); g.gain.linearRampToValueAtTime(0.0001, t + passo - 0.005);
      o.start(t); o.stop(t + passo);
    }
  } catch (e) { }
  if (navigator.vibrate) navigator.vibrate([500, 150, 500, 150, 500, 150, 500, 150, 500]);
}
async function avisarNovo(novos) {
  if (!local('notif')) return;
  const p = novos[0];
  bip();
  toast(novos.length > 1 ? `🆕 ${novos.length} pedidos novos!` : `🆕 Novo pedido #${p.id} — ${p.cliente}`);
  // No modo de teste não existe push: mostra a notificação do sistema direto pelo app.
  if (!NUVEM && document.hidden && 'Notification' in window && Notification.permission === 'granted') {
    const reg = await navigator.serviceWorker?.getRegistration();
    const corpo = p.itens.map(i => `${catPorId(i.categoria_id).emoji} ${i.quantidade || ''} ${i.descricao}`).join(' · ');
    if (reg) reg.showNotification(`🆕 Novo pedido #${p.id} — ${p.cliente}`, { body: corpo, icon: 'icones/icone-192.png' });
  }
}

// ---------------- modal ----------------
function abrirModal(html) { $('#modal-caixa').innerHTML = html; $('#modal').hidden = false; }
function fecharModal() { $('#modal').hidden = true; $('#modal-caixa').innerHTML = ''; E.modalPedido = null; }
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal' || e.target.closest('[data-fechar]')) fecharModal(); });

// ---------------- telas ----------------
function desenhar() {
  const app = $('#app');
  app.innerHTML = `
    <header class="topo">
      <div class="marca">🥐 ${esc(CFG.NOME || 'Encomendas')}</div>
      ${E.offline ? '<span class="selo vermelho">sem internet</span>' : ''}
      ${!NUVEM ? '<span class="selo">modo de teste</span>' : ''}
    </header>
    <main id="conteudo"></main>
    <nav class="rodape">
      <button data-tela="novo" class="${E.tela === 'novo' ? 'ativo' : ''}"><b>➕</b><span>Novo pedido</span></button>
      <button data-tela="pedidos" class="${E.tela === 'pedidos' ? 'ativo' : ''}"><b>📋</b><span>Pedidos</span></button>
      <button data-tela="produtos" class="${E.tela === 'produtos' ? 'ativo' : ''}"><b>🧺</b><span>Produtos</span></button>
      <button data-tela="relatorio" class="${E.tela === 'relatorio' ? 'ativo' : ''}"><b>📊</b><span>Relatório</span></button>
      <button data-tela="ajustes" class="${E.tela === 'ajustes' ? 'ativo' : ''}"><b>⚙️</b><span>Ajustes</span></button>
    </nav>`;
  const c = $('#conteudo');
  if (E.tela === 'novo') telaForm(c); else if (E.tela === 'ajustes') telaAjustes(c); else if (E.tela === 'produtos') telaProdutos(c); else if (E.tela === 'relatorio') telaRelatorio(c); else telaPedidos(c);
}

// ----- Produtos (o que a padaria vende, com preço e "tem / acabou") -----
const UNIDADES = ['unidade', 'cento', 'pacote', 'kg', 'dúzia', 'fatia', 'litro'];
// grupo dentro da aba (ex.: Salgados → "Mini salgados"); vazio = grupo principal, com o nome da própria aba
const grupoDe = p => p.grupo || '';
function gruposDaAba(catId) {
  const g = new Set(E.produtos.filter(p => p.categoria_id === catId && p.grupo).map(p => p.grupo));
  return g.size ? ['', ...[...g].sort((a, b) => a.localeCompare(b, 'pt'))] : [];
}
function produtosVisiveis() {
  const grupos = gruposDaAba(E.pAba);
  if (grupos.length && !grupos.includes(E.pGrupo)) E.pGrupo = '';
  return E.produtos.filter(p => p.categoria_id === E.pAba && (!grupos.length || grupoDe(p) === E.pGrupo))
    .sort((a, b) => a.ordem - b.ordem || a.id - b.id);
}
function telaProdutos(c) {
  if (!E.cats.some(x => x.id === E.pAba)) E.pAba = E.cats[0]?.id ?? null;
  const aba = E.pAba;
  const lista = produtosVisiveis();
  const daAba = E.produtos.filter(p => p.categoria_id === aba), grupos = gruposDaAba(aba);
  const acabou = lista.filter(p => !p.disponivel).length;
  c.innerHTML = `
    <div class="abas">
      ${E.cats.map(a => { const n = E.produtos.filter(p => p.categoria_id === a.id && !p.disponivel).length; return `<button class="aba ${aba === a.id ? 'ativa' : ''}" data-acao="p-aba" data-aba="${a.id}" style="--cor:${corCat(a.id)}">${a.emoji} ${esc(a.nome)}${n ? `<span class="cont" title="acabaram">${n}</span>` : ''}</button>`; }).join('')}
      <button class="aba mais" data-acao="nova-aba">＋ Nova aba</button>
    </div>
    ${grupos.length ? `<div class="seg p-grupos">${grupos.map(g => {
      const n = daAba.filter(p => grupoDe(p) === g).length, sem = daAba.filter(p => grupoDe(p) === g && !p.disponivel).length;
      return `<button class="${g === E.pGrupo ? 'sel' : ''}" data-acao="p-grupo" data-g="${esc(g)}">${esc(g || catPorId(aba).nome)} <small>(${n})</small>${sem ? ` <span class="cont">${sem}</span>` : ''}</button>`;
    }).join('')}</div>` : ''}
    <div class="p-resumo">
      <span>${lista.length} produto${lista.length === 1 ? '' : 's'}${acabou ? ` · <b class="txt-vermelho">${acabou} ${acabou === 1 ? 'acabou' : 'acabaram'}</b>` : ''}</span>
      ${acabou ? '<button class="bt claro mini" data-acao="p-tudo-tem">✅ Tudo tem de novo</button>' : ''}
    </div>
    <div class="prods">
      ${lista.map(p => `
      <div class="prod ${p.disponivel ? '' : 'acabou'}" style="--cor:${corCat(aba)}">
        <div class="p-info">
          <div class="p-nome">${esc(p.nome)}</div>
          ${p.detalhe ? `<div class="p-det">${esc(p.detalhe)}</div>` : ''}
          <div class="p-preco">${p.preco != null ? `${brl(p.preco)} <small>/ ${esc(p.unidade || 'unidade')}</small>` : '<small>sem preço</small>'}</div>
        </div>
        <div class="p-tem">
          <button class="sim ${p.disponivel ? 'sel' : ''}" data-acao="p-tem" data-id="${p.id}" data-v="1">✅ Tem</button>
          <button class="nao ${p.disponivel ? '' : 'sel'}" data-acao="p-tem" data-id="${p.id}" data-v="0">❌ Acabou</button>
        </div>
        <button class="p-edit" data-acao="p-editar" data-id="${p.id}" title="Editar">✏️</button>
      </div>`).join('') || `<p class="vazio">Nenhum produto ${grupos.length ? `em "${esc(E.pGrupo || catPorId(aba).nome)}"` : 'nesta aba'} ainda.</p>`}
      ${aba != null ? '<button class="bt claro largo" data-acao="p-novo">＋ Novo produto</button>' : ''}
    </div>`;
}
function modalProduto(p) {
  let un = p?.unidade || 'unidade', cat = p?.categoria_id ?? E.pAba;
  abrirModal(`
    <div class="m-topo"><h2>${p ? 'Editar produto' : 'Novo produto'}</h2><button class="x" data-fechar>✕</button></div>
    <form id="form-prod" class="form" style="padding:0 0 8px">
      <label>Nome<input name="nome" value="${esc(p?.nome || '')}" placeholder="Ex.: Coca-Cola 2 litros" maxlength="60"></label>
      <label>Detalhe (opcional)<input name="detalhe" value="${esc(p?.detalhe || '')}" placeholder="Ex.: sabores, recheio, tamanho" maxlength="140"></label>
      <label>Grupo dentro da aba (opcional)<input name="grupo" list="p-grupos-lista" value="${esc(p ? (p.grupo || '') : E.pGrupo || '')}" placeholder="Ex.: Mini salgados" maxlength="40"></label>
      <datalist id="p-grupos-lista">${[...new Set(E.produtos.filter(x => x.grupo).map(x => x.grupo))].map(g => `<option value="${esc(g)}">`).join('')}</datalist>
      <p class="miudo">Deixe vazio para ficar no grupo principal da aba.</p>
      <label>Preço (R$)<input name="preco" inputmode="decimal" value="${p?.preco != null ? Number(p.preco).toFixed(2).replace('.', ',') : ''}" placeholder="Ex.: 7,50"></label>
      <p class="miudo">Vendido por:</p>
      <div class="chips" id="p-un">${UNIDADES.map(u => `<button type="button" class="chip ${u === un ? 'sel' : ''}" data-un="${u}">${u}</button>`).join('')}</div>
      <p class="miudo">Fica na aba:</p>
      <div class="chips" id="p-cat">${E.cats.map(c => `<button type="button" class="chip ${c.id === cat ? 'sel' : ''}" style="--cor:${corCat(c.id)}" data-cat="${c.id}">${c.emoji} ${esc(c.nome)}</button>`).join('')}</div>
      <button class="bt verde grande" type="submit">${p ? 'Salvar' : 'Adicionar produto'}</button>
      ${p ? '<button type="button" class="bt claro largo vermelho" id="p-apagar">🗑 Apagar produto</button>' : ''}
    </form>`);
  const f = $('#form-prod');
  f.querySelectorAll('[data-un]').forEach(b => b.onclick = () => { un = b.dataset.un; f.querySelectorAll('[data-un]').forEach(x => x.classList.toggle('sel', x === b)); });
  f.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { cat = Number(b.dataset.cat); f.querySelectorAll('[data-cat]').forEach(x => x.classList.toggle('sel', x === b)); });
  if (!p) setTimeout(() => f.nome.focus(), 50);
  f.onsubmit = async e => {
    e.preventDefault();
    const nome = f.nome.value.trim(); if (!nome) return toast('Escreva o nome do produto.', 'erro');
    const preco = f.preco.value.trim() ? numero(f.preco.value) : null;
    if (f.preco.value.trim() && preco == null) return toast('Preço inválido. Ex.: 7,50', 'erro');
    let grupo = f.grupo.value.trim();
    if (!grupo || grupo.toLowerCase() === catPorId(cat).nome.toLowerCase()) grupo = null;
    const dados = { nome, detalhe: f.detalhe.value.trim() || null, preco, unidade: un, categoria_id: cat, grupo };
    if (!p) dados.ordem = E.produtos.filter(x => x.categoria_id === cat).length + 1;
    try {
      await db.salvarProduto(p ? { id: p.id, ...dados } : dados);
      fecharModal(); await carregar(); E.pAba = cat; E.pGrupo = grupo || ''; local('paba', cat); desenhar();
      toast(p ? 'Produto atualizado ✅' : `"${nome}" adicionado ✅`, 'ok');
    } catch (er) { console.error(er); toast('Não consegui salvar o produto.', 'erro'); }
  };
  const apagar = $('#p-apagar');
  if (apagar) apagar.onclick = async () => {
    if (!confirm(`Apagar "${p.nome}" da lista de produtos?`)) return;
    try { await db.apagarProduto(p.id); fecharModal(); await carregar(); desenhar(); toast('Produto apagado'); }
    catch (er) { console.error(er); toast('Não consegui apagar.', 'erro'); }
  };
}
function irPara(tela) {
  if (tela === 'novo' && E.form && E.form.id) E.form = null; // estava editando: "Novo pedido" começa em branco
  E.tela = tela; if (tela !== 'novo') local('tela', tela);
  desenhar(); scrollTo(0, 0);
}

// ----- Pedidos (produção) -----
const itensDaAba = (p, aba = E.aba) => aba === 'todos' ? p.itens : p.itens.filter(i => i.categoria_id === aba);
function situacao(p, itens) {
  if (p.status !== 'aberto') return 'final';
  return itens.every(i => i.status === 'pronto') ? 'pronto' : 'afazer';
}
function telaPedidos(c) {
  if (E.aba !== 'todos' && !E.cats.some(x => x.id === E.aba)) E.aba = 'todos';
  const abas = [{ id: 'todos', nome: 'Todos', emoji: '📋' }, ...E.cats];
  const contar = (aba, filtro) => E.pedidos.filter(p => { const it = itensDaAba(p, aba); return it.length && situacao(p, it) === filtro; }).length;
  const hoje = hojeISO();
  let lista = E.pedidos.map(p => ({ p, it: itensDaAba(p) })).filter(x => x.it.length && situacao(x.p, x.it) === E.filtro);
  const chave = x => (x.p.entrega_data || '9999') + (hora(x.p.entrega_hora) || '99:99') + String(x.p.id).padStart(8, '0');
  lista.sort((a, b) => chave(a) < chave(b) ? -1 : 1);
  if (E.filtro === 'final') lista.reverse();

  let html = '', grupo = null;
  for (const x of lista) {
    const g = E.filtro !== 'final' && x.p.entrega_data < hoje ? 'atrasados' : x.p.entrega_data;
    if (g !== grupo) {
      grupo = g;
      html += `<h3 class="dia ${g === 'atrasados' ? 'vermelho' : ''}">${g === 'atrasados' ? '⚠️ Atrasados' : esc(rotuloData(g))}</h3>`;
    }
    html += cartao(x.p, x.it);
  }
  const vazio = { afazer: 'Nenhum pedido para fazer aqui. 🎉', pronto: 'Nenhum pedido pronto esperando o cliente.', final: 'Nenhum pedido finalizado nos últimos 30 dias.' }[E.filtro];

  c.innerHTML = `
    <div class="abas" id="abas">
      ${abas.map(a => { const n = contar(a.id, 'afazer'); return `<button class="aba ${E.aba === a.id ? 'ativa' : ''}" data-acao="aba" data-aba="${a.id}" style="--cor:${a.id === 'todos' ? '#7a3e14' : corCat(a.id)}">${a.emoji} ${esc(a.nome)}${n ? `<span class="cont">${n}</span>` : ''}</button>`; }).join('')}
      <button class="aba mais" data-acao="nova-aba">＋ Nova aba</button>
    </div>
    <div class="filtros">
      <button class="${E.filtro === 'afazer' ? 'ativo' : ''}" data-acao="filtro" data-f="afazer">A fazer (${contar(E.aba, 'afazer')})</button>
      <button class="${E.filtro === 'pronto' ? 'ativo' : ''}" data-acao="filtro" data-f="pronto">Prontos (${contar(E.aba, 'pronto')})</button>
      <button class="${E.filtro === 'final' ? 'ativo' : ''}" data-acao="filtro" data-f="final">Finalizados</button>
    </div>
    <div class="lista">${html || `<p class="vazio">${vazio}</p>`}</div>`;
  const ativa = $('.aba.ativa', c); if (ativa) ativa.scrollIntoView({ inline: 'center', block: 'nearest' });
}
function cartao(p, itens) {
  const atrasado = p.status === 'aberto' && p.entrega_data < hojeISO();
  const ids = itens.map(i => i.id).join(',');
  let acoes = '';
  if (p.status === 'aberto') {
    if (E.aba === 'todos') {
      const prontos = itens.filter(i => i.status === 'pronto').length;
      acoes = prontos === itens.length
        ? `<button class="bt verde" data-acao="entregar" data-id="${p.id}">🤝 Entregue ao cliente</button>`
        : `<span class="progresso">${prontos} de ${itens.length} ${itens.length === 1 ? 'item pronto' : 'itens prontos'}</span>`;
    } else {
      const falta = itens.some(i => i.status !== 'pronto');
      if (itens.some(i => i.status === 'novo')) acoes += `<button class="bt laranja" data-acao="itens" data-st="fazendo" data-ids="${ids}">👩‍🍳 Começar</button>`;
      acoes += falta
        ? `<button class="bt verde" data-acao="itens" data-st="pronto" data-ids="${ids}">✅ Pronto</button>`
        : `<button class="bt claro" data-acao="itens" data-st="fazendo" data-ids="${ids}">↩ Ainda não está pronto</button>`;
    }
  }
  const selo = p.status === 'cancelado' ? '<b class="vermelho">CANCELADO</b>' : p.status === 'entregue' ? '<b class="verde-txt">✔ Entregue</b>' : '';
  return `<article class="cartao ${atrasado ? 'atrasado' : ''} st-${p.status}" data-acao="abrir" data-id="${p.id}">
    <div class="c-topo"><span class="num">#${p.id}</span><b class="cli">${esc(p.cliente)}</b><span class="hora">${hora(p.entrega_hora) || '—'}</span></div>
    <div class="c-sub">${p.tipo_entrega === 'entrega' ? '🛵 Entrega' : '🛍️ Retirada'}${p.origem === 'whatsapp' ? ' · <b class="wpp">💬 WhatsApp</b>' : ''} ${selo}</div>
    <ul class="c-itens">${itens.map(i => `<li>
      <span class="ponto st-${i.status}"></span>
      ${E.aba === 'todos' ? `<span class="cat-mini" title="${esc(catPorId(i.categoria_id).nome)}">${catPorId(i.categoria_id).emoji}</span>` : ''}
      <span class="desc">${i.quantidade ? `<b>${esc(i.quantidade)}</b> ` : ''}${esc(i.descricao)}</span>
      <small class="st-txt st-${i.status}">${ROTULO_ST[i.status]}</small></li>`).join('')}</ul>
    ${p.observacoes ? `<div class="c-obs">📝 ${esc(p.observacoes)}</div>` : ''}
    ${acoes ? `<div class="c-acoes">${acoes}</div>` : ''}
  </article>`;
}
function linkWhats(p, texto) {
  let d = String(p.telefone || '').replace(/\D/g, '');
  if (d.length < 10) return null;
  if (d.length <= 11) d = '55' + d;
  return `https://wa.me/${d}?text=${encodeURIComponent(texto)}`;
}
function abrirPedido(id, atualizar) {
  const p = E.pedidos.find(x => x.id === id);
  if (!p) { if (atualizar) fecharModal(); return; }
  E.modalPedido = id;
  const falta = (Number(p.valor_total) || 0) - (Number(p.valor_pago) || 0);
  const tudoPronto = p.itens.every(i => i.status === 'pronto');
  const wpp = linkWhats(p, `Olá, ${p.cliente}! Seu pedido #${p.id} já está pronto${p.tipo_entrega === 'entrega' ? ' e logo sai para entrega' : ' para retirada'}. 😊`);
  abrirModal(`
    <div class="m-topo"><h2>Pedido #${p.id}</h2><button class="x" data-fechar>✕</button></div>
    <p class="m-cli"><b>${esc(p.cliente)}</b>${p.telefone ? ` · 📞 <a href="tel:${esc(p.telefone)}">${esc(p.telefone)}</a>` : ''}</p>
    <p>📅 <b>${esc(rotuloData(p.entrega_data))}</b>${p.entrega_hora ? ` às <b>${hora(p.entrega_hora)}</b>` : ''}</p>
    <p>${p.tipo_entrega === 'entrega' ? `🛵 Entrega${p.endereco ? ': ' + esc(p.endereco) : ''}` : '🛍️ Retirada na loja'}</p>
    ${p.status !== 'aberto' ? `<p class="aviso ${p.status === 'cancelado' ? 'vermelho' : ''}">${p.status === 'cancelado' ? '❌ Pedido cancelado' : '✔ Pedido entregue ao cliente'}</p>` : ''}
    <h3>Itens</h3>
    <ul class="m-itens">${p.itens.map(i => `<li style="--cor:${corCat(i.categoria_id)}">
      <span class="tag">${catPorId(i.categoria_id).emoji} ${esc(catPorId(i.categoria_id).nome)}</span>
      <span class="desc">${i.quantidade ? `<b>${esc(i.quantidade)}</b> ` : ''}${esc(i.descricao)}</span>
      ${p.status === 'aberto' ? `<button class="st-bt st-${i.status}" data-acao="ciclo" data-ids="${i.id}" data-st="${i.status === 'novo' ? 'fazendo' : i.status === 'fazendo' ? 'pronto' : 'novo'}">${ROTULO_ST[i.status]}</button>` : `<small class="st-txt st-${i.status}">${ROTULO_ST[i.status]}</small>`}</li>`).join('')}</ul>
    ${p.observacoes ? `<p class="c-obs">📝 ${esc(p.observacoes)}</p>` : ''}
    ${p.valor_total ? `<p class="valores">Total <b>${brl(p.valor_total)}</b> · Pago <b>${brl(p.valor_pago)}</b> · ${falta > 0 ? `<b class="vermelho">Falta ${brl(falta)}</b>` : '<b class="verde-txt">Pago</b>'}</p>` : ''}
    <p class="miudo">Anotado${p.criado_por ? ' por ' + esc(p.criado_por) : ''} em ${new Date(p.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</p>
    <div class="m-acoes">
      ${p.status === 'aberto' ? `<button class="bt verde" data-acao="entregar" data-id="${p.id}">🤝 Entregue ao cliente</button>` : `<button class="bt claro" data-acao="reabrir" data-id="${p.id}">↩ Reabrir pedido</button>`}
      ${wpp && p.status === 'aberto' && tudoPronto ? `<a class="bt whats" href="${wpp}" target="_blank" rel="noopener">💬 Avisar cliente no WhatsApp</a>` : ''}
      ${p.status === 'aberto' ? `<button class="bt claro" data-acao="editar" data-id="${p.id}">✏️ Editar pedido</button>` : ''}
      ${p.status === 'aberto' ? `<button class="bt claro vermelho" data-acao="cancelar" data-id="${p.id}">❌ Cancelar pedido</button>` : `<button class="bt claro vermelho" data-acao="excluir" data-id="${p.id}">🗑 Apagar de vez</button>`}
    </div>`);
}

// ----- Novo pedido / editar (balcão) -----
function formVazio() {
  const cat = E.aba !== 'todos' && E.cats.some(c => c.id === E.aba) ? E.aba : (local('ultimaCat') || E.cats[0]?.id);
  return {
    cliente: '', telefone: '', entrega_data: '', entrega_hora: '', tipo_entrega: 'retirada', endereco: '', observacoes: '',
    valor_total: '', valor_pago: '', criado_por: local('atendente') || '',
    itens: [{ categoria_id: E.cats.some(c => c.id === cat) ? cat : E.cats[0]?.id, descricao: '', quantidade: '' }],
  };
}
function formDoPedido(p) {
  const valor = v => v == null || v === '' ? '' : String(v).replace('.', ',');
  return {
    id: p.id, cliente: p.cliente, telefone: p.telefone || '', entrega_data: p.entrega_data, entrega_hora: hora(p.entrega_hora),
    tipo_entrega: p.tipo_entrega || 'retirada', endereco: p.endereco || '', observacoes: p.observacoes || '',
    valor_total: valor(p.valor_total), valor_pago: Number(p.valor_pago) ? valor(p.valor_pago) : '', criado_por: p.criado_por || '',
    itens: p.itens.map(i => ({ id: i.id, categoria_id: i.categoria_id, descricao: i.descricao, quantidade: i.quantidade || '' })),
  };
}
function linhaItem(it, i) {
  const cats = E.cats.some(c => c.id === it.categoria_id) ? E.cats : [...E.cats, catPorId(it.categoria_id)];
  return `<div class="item" data-i="${i}">
    <div class="chips">${cats.filter(c => c.id).map(c => `<button type="button" class="chip ${c.id === it.categoria_id ? 'sel' : ''}" style="--cor:${corCat(c.id)}" data-acao="item-cat" data-i="${i}" data-cat="${c.id}">${c.emoji} ${esc(c.nome)}</button>`).join('')}</div>
    <div class="item-linha">
      <input class="qtd" data-i="${i}" data-campo="quantidade" value="${esc(it.quantidade)}" placeholder="Qtd" autocomplete="off">
      <input class="desc" data-i="${i}" data-campo="descricao" value="${esc(it.descricao)}" placeholder="O que é? Ex.: coxinha de frango" list="sugestoes" autocomplete="off">
      ${E.form.itens.length > 1 ? `<button type="button" class="rem" data-acao="rem-item" data-i="${i}" title="Tirar item">✕</button>` : ''}
    </div>
  </div>`;
}
function telaForm(c) {
  if (!E.form) E.form = formVazio();
  const f = E.form;
  if (!E.cats.length) { c.innerHTML = `<p class="vazio">Crie pelo menos uma aba em Ajustes antes de anotar pedidos.</p>`; return; }
  const sugestoes = [...new Set(E.pedidos.flatMap(p => p.itens.map(i => i.descricao.trim())))].sort().slice(0, 300);
  const dia = n => `<button type="button" class="chip ${f.entrega_data === hojeISO(n) ? 'sel' : ''}" data-acao="dia" data-n="${n}">${['Hoje', 'Amanhã', 'Depois de amanhã'][n]}</button>`;
  c.innerHTML = `
  <form id="form-pedido" class="form" autocomplete="off" novalidate>
    <h2>${f.id ? `✏️ Editando pedido #${f.id}` : '➕ Novo pedido'}</h2>
    <label>Nome do cliente *<input name="cliente" value="${esc(f.cliente)}" placeholder="Ex.: Maria Silva"></label>
    <label>Telefone / WhatsApp<input name="telefone" type="tel" inputmode="tel" value="${esc(f.telefone)}" placeholder="(11) 91234-5678"></label>
    <div class="duas">
      <label>Para o dia *<input name="entrega_data" type="date" value="${esc(f.entrega_data)}"></label>
      <label>Horário<input name="entrega_hora" type="time" value="${esc(f.entrega_hora)}"></label>
    </div>
    <div class="chips dias">${dia(0)}${dia(1)}${dia(2)}</div>
    <div class="seg">
      <button type="button" class="${f.tipo_entrega === 'retirada' ? 'sel' : ''}" data-acao="tipo" data-t="retirada">🛍️ Retira na loja</button>
      <button type="button" class="${f.tipo_entrega === 'entrega' ? 'sel' : ''}" data-acao="tipo" data-t="entrega">🛵 Entregar</button>
    </div>
    ${f.tipo_entrega === 'entrega' ? `<label>Endereço de entrega<input name="endereco" value="${esc(f.endereco)}" placeholder="Rua, número, bairro"></label>` : ''}
    <h3>O que o cliente pediu</h3>
    <p class="miudo">Escolha a aba de cada item: ele aparece na aba certa para quem vai fazer.</p>
    <div id="itens">${f.itens.map(linhaItem).join('')}</div>
    <button type="button" class="bt claro largo" data-acao="add-item">➕ Adicionar outro item</button>
    <datalist id="sugestoes">${sugestoes.map(s => `<option value="${esc(s)}">`).join('')}</datalist>
    <label>Observações<textarea name="observacoes" rows="3" placeholder="Ex.: escrever 'Parabéns Ana' no bolo, sem lactose, vela nº 5…">${esc(f.observacoes)}</textarea></label>
    <div class="duas">
      <label>Valor total (R$)<input name="valor_total" inputmode="decimal" value="${esc(f.valor_total)}" placeholder="0,00"></label>
      <label>Já pagou / sinal (R$)<input name="valor_pago" inputmode="decimal" value="${esc(f.valor_pago)}" placeholder="0,00"></label>
    </div>
    <label>Quem anotou<input name="criado_por" value="${esc(f.criado_por)}" placeholder="Seu nome"></label>
    <button type="submit" class="bt verde grande" id="bt-salvar">${f.id ? '💾 Salvar alterações' : '✅ Salvar e enviar pedido'}</button>
    ${f.id ? '<button type="button" class="bt claro largo" data-acao="sair-edicao">Desistir da edição</button>' : '<button type="button" class="bt claro largo" data-acao="limpar">Limpar tudo</button>'}
  </form>`;
  const form = $('#form-pedido');
  form.addEventListener('input', e => {
    const el = e.target;
    if (el.dataset.campo) E.form.itens[+el.dataset.i][el.dataset.campo] = el.value;
    else if (el.name) {
      E.form[el.name] = el.value;
      if (el.name === 'entrega_data') form.querySelectorAll('.dias .chip').forEach(b => b.classList.toggle('sel', el.value === hojeISO(+b.dataset.n)));
    }
  });
  form.addEventListener('submit', salvarForm);
}
function redesenharItens() { $('#itens').innerHTML = E.form.itens.map(linhaItem).join(''); }
async function salvarForm(ev) {
  ev.preventDefault();
  const f = E.form;
  const itens = f.itens.filter(i => i.descricao.trim() || i.quantidade.trim());
  if (!f.cliente.trim()) return toast('Coloque o nome do cliente.', 'erro');
  if (!f.entrega_data) return toast('Escolha o dia do pedido.', 'erro');
  if (!itens.length) return toast('Coloque pelo menos um item.', 'erro');
  if (itens.some(i => !i.descricao.trim())) return toast('Tem item sem descrição (o que é?).', 'erro');
  if (itens.some(i => !i.categoria_id)) return toast('Escolha a aba de cada item.', 'erro');
  if (!f.id && f.entrega_data < hojeISO() && !confirm('A data escolhida já passou. Salvar mesmo assim?')) return;
  const total = numero(f.valor_total), pago = numero(f.valor_pago);
  const dados = {
    id: f.id, cliente: f.cliente.trim(), telefone: f.telefone.trim() || null, entrega_data: f.entrega_data, entrega_hora: f.entrega_hora || null,
    tipo_entrega: f.tipo_entrega, endereco: f.tipo_entrega === 'entrega' ? (f.endereco.trim() || null) : null, observacoes: f.observacoes.trim() || null,
    valor_total: total, valor_pago: pago || 0, criado_por: f.criado_por.trim() || null,
  };
  if (!dados.id) delete dados.id;
  local('atendente', dados.criado_por || '');
  const bt = $('#bt-salvar'); bt.disabled = true; bt.textContent = 'Enviando…';
  try {
    const id = await db.salvarPedido(dados, itens.map(i => ({ id: i.id, categoria_id: i.categoria_id, descricao: i.descricao.trim(), quantidade: i.quantidade.trim() || null })));
    E.meus.add(id);
    local('ultimaCat', itens[itens.length - 1].categoria_id);
    db.notificar(id, f.id ? 'alterado' : 'novo');
    await carregar();
    toast(f.id ? `Pedido #${id} atualizado ✅` : `Pedido #${id} enviado para a produção ✅`, 'ok');
    const editando = !!f.id; E.form = null;
    if (editando) { E.tela = 'pedidos'; desenhar(); abrirPedido(id); } else { desenhar(); scrollTo(0, 0); }
  } catch (e) {
    console.error(e); bt.disabled = false; bt.textContent = 'Tentar de novo';
    toast('Não consegui salvar. Confira a internet e tente de novo.', 'erro');
  }
}

// ----- Ajustes -----
function estadoNotif() {
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return { txt: 'Este navegador não aceita notificações. No iPhone: abra no Safari → Compartilhar → "Adicionar à Tela de Início" e abra pelo ícone.', pode: false };
  if (Notification.permission === 'denied') return { txt: '🚫 Bloqueadas. Libere as notificações deste site nas configurações do navegador.', pode: false };
  if (local('notif') && Notification.permission === 'granted') return { txt: '✅ Ligadas: este celular avisa quando chega pedido novo.', ligado: true, pode: true };
  return { txt: '🔕 Desligadas neste celular.', pode: true };
}
// ---------------- relatório (pela data de entrega) ----------------
const PERIODOS = { hoje: 'Hoje', ontem: 'Ontem', semana: '7 dias', mes: 'Este mês', passado: 'Mês passado' };
function periodo(chave) {
  const d = new Date(), ano = d.getFullYear(), mes = d.getMonth();
  const iso = x => `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
  if (chave === 'ontem') return [hojeISO(-1), hojeISO(-1)];
  if (chave === 'semana') return [hojeISO(-6), hojeISO()];
  if (chave === 'mes') return [iso(new Date(ano, mes, 1)), iso(new Date(ano, mes + 1, 0))];
  if (chave === 'passado') return [iso(new Date(ano, mes - 1, 1)), iso(new Date(ano, mes, 0))];
  return [hojeISO(), hojeISO()];
}
function resumoRelatorio(peds) {
  const validos = peds.filter(p => p.status !== 'cancelado');
  const soma = (l, k) => l.reduce((t, p) => t + (Number(p[k]) || 0), 0);
  const r = {
    total: validos.length, entregues: validos.filter(p => p.status === 'entregue').length,
    abertos: validos.filter(p => p.status === 'aberto').length, cancelados: peds.length - validos.length,
    vendido: soma(validos, 'valor_total'), recebido: soma(validos, 'valor_pago'),
    whatsapp: validos.filter(p => p.origem === 'whatsapp').length, entrega: validos.filter(p => p.tipo_entrega === 'entrega').length,
    porAba: [], clientes: [],
  };
  r.aReceber = Math.max(0, validos.reduce((t, p) => t + Math.max(0, (Number(p.valor_total) || 0) - (Number(p.valor_pago) || 0)), 0));
  // o que mais saiu: soma as quantidades por produto, separado por aba
  const abas = new Map();
  for (const p of validos) for (const i of p.itens || []) {
    const aba = abas.get(i.categoria_id) || new Map(); abas.set(i.categoria_id, aba);
    const nome = String(i.descricao || '').trim(), chave = nome.toLowerCase();
    const it = aba.get(chave) || { nome, qtd: 0, semNumero: 0, pedidos: new Set() }; aba.set(chave, it);
    const q = numero(i.quantidade); if (q != null && q > 0) it.qtd += q; else it.semNumero++;
    it.pedidos.add(p.id);
  }
  r.porAba = [...abas].map(([id, m]) => ({ cat: catPorId(id), id, itens: [...m.values()].sort((a, b) => b.qtd - a.qtd || b.pedidos.size - a.pedidos.size) }))
    .sort((a, b) => (E.todasCats.findIndex(c => c.id === a.id)) - (E.todasCats.findIndex(c => c.id === b.id)));
  const cli = new Map();
  for (const p of validos) { const k = p.cliente.trim().toLowerCase(); const c = cli.get(k) || { nome: p.cliente.trim(), n: 0, valor: 0 }; c.n++; c.valor += Number(p.valor_total) || 0; cli.set(k, c); }
  r.clientes = [...cli.values()].sort((a, b) => b.n - a.n || b.valor - a.valor).slice(0, 5);
  return r;
}
const qtdTexto = it => `${it.qtd ? it.qtd.toLocaleString("pt-BR") + " " : ""}${it.nome}`;
async function telaRelatorio(c) {
  const chave = E.rPer, [de, ate] = periodo(chave);
  const titulo = de === ate ? rotuloData(de) : `${dataCurta(de)} a ${dataCurta(ate)}`;
  c.innerHTML = `
    <div class="chips r-pers">${Object.entries(PERIODOS).map(([k, v]) => `<button class="chip ${k === chave ? 'sel' : ''}" data-acao="r-per" data-p="${k}">${v}</button>`).join('')}</div>
    <p class="r-titulo">📅 ${esc(titulo)} <small>· pela data de entrega</small></p>
    <div id="r-corpo"><p class="vazio">Carregando…</p></div>`;
  let peds;
  try { peds = await db.relatorio(de, ate); } catch (e) { console.error(e); $('#r-corpo', c).innerHTML = '<p class="vazio">Não consegui carregar o relatório. Confira a internet e tente de novo.</p>'; return; }
  if (E.tela !== 'relatorio' || E.rPer !== chave || !document.body.contains(c)) return; // trocou de tela/período enquanto carregava
  const r = resumoRelatorio(peds); E.rUltimo = { r, titulo };
  const corpo = $('#r-corpo', c);
  if (!peds.length) { corpo.innerHTML = '<p class="vazio">Nenhum pedido neste período.</p>'; return; }
  corpo.innerHTML = `
    <div class="r-cards">
      <div class="r-card"><b>${r.total}</b><span>pedido${r.total === 1 ? '' : 's'}</span></div>
      <div class="r-card verde"><b>${r.entregues}</b><span>entregue${r.entregues === 1 ? '' : 's'}</span></div>
      <div class="r-card laranja"><b>${r.abertos}</b><span>em aberto</span></div>
      <div class="r-card vermelho"><b>${r.cancelados}</b><span>cancelado${r.cancelados === 1 ? '' : 's'}</span></div>
    </div>
    <div class="r-bloco">
      <h3>💰 Dinheiro</h3>
      <div class="r-linha"><span>Total dos pedidos</span><b>${brl(r.vendido)}</b></div>
      <div class="r-linha"><span>Já recebido</span><b class="verde-txt">${brl(r.recebido)}</b></div>
      <div class="r-linha"><span>Falta receber</span><b class="${r.aReceber ? 'vermelho' : ''}">${brl(r.aReceber)}</b></div>
      <p class="miudo">Só conta os pedidos em que o valor foi anotado.</p>
    </div>
    <div class="r-bloco">
      <h3>📥 De onde vieram</h3>
      <div class="r-linha"><span>🏪 Balcão</span><b>${r.total - r.whatsapp}</b></div>
      <div class="r-linha"><span>💬 WhatsApp</span><b>${r.whatsapp}</b></div>
      <div class="r-linha"><span>🛍️ Retirada / 🛵 Entrega</span><b>${r.total - r.entrega} / ${r.entrega}</b></div>
    </div>
    <div class="r-bloco">
      <h3>🏆 O que mais saiu</h3>
      ${r.porAba.map(a => `<h4 style="color:${corCat(a.id)}">${a.cat.emoji} ${esc(a.cat.nome)}</h4>
        ${a.itens.map(it => `<div class="r-linha"><span>${esc(qtdTexto(it))}</span><small>${it.pedidos.size} pedido${it.pedidos.size === 1 ? '' : 's'}</small></div>`).join('')}`).join('') || '<p class="miudo">Nenhum item.</p>'}
    </div>
    <div class="r-bloco">
      <h3>⭐ Clientes que mais pediram</h3>
      ${r.clientes.map((k, n) => `<div class="r-linha"><span>${n + 1}. ${esc(k.nome)}</span><b>${k.n} pedido${k.n === 1 ? '' : 's'}${k.valor ? ` · ${brl(k.valor)}` : ''}</b></div>`).join('')}
    </div>
    <button class="bt claro largo" data-acao="r-enviar">📤 Enviar resumo (WhatsApp)</button>`;
}
function textoRelatorio() {
  const { r, titulo } = E.rUltimo || {}; if (!r) return '';
  const l = [`📊 *Relatório da padaria* — ${titulo}`, '', `Pedidos: ${r.total} (entregues ${r.entregues}, em aberto ${r.abertos}, cancelados ${r.cancelados})`,
    `Total: ${brl(r.vendido)} · Recebido: ${brl(r.recebido)} · Falta: ${brl(r.aReceber)}`, `Balcão: ${r.total - r.whatsapp} · WhatsApp: ${r.whatsapp}`, '', '*O que mais saiu*'];
  for (const a of r.porAba) { l.push(`${a.cat.emoji} ${a.cat.nome}`); a.itens.forEach(it => l.push(`  • ${qtdTexto(it)}`)); }
  return l.join('\n');
}
function telaAjustes(c) {
  const n = estadoNotif();
  c.innerHTML = `
    <section class="bloco">
      <h3>🔔 Avisos de pedido novo</h3>
      <p>${n.txt}</p>
      ${n.pode ? (n.ligado
        ? `<button class="bt claro largo" data-acao="teste-notif">Enviar um aviso de teste</button><button class="bt claro largo" data-acao="desligar-notif">Desligar neste celular</button>`
        : `<button class="bt laranja largo" data-acao="ligar-notif">Ligar avisos neste celular</button>`) : ''}
      <p class="miudo">Ligue no celular da produção. O celular que anota os pedidos não recebe aviso do próprio pedido.</p>
    </section>
    <section class="bloco" id="bloco-atendente">
      <h3>🤖 Atendente do WhatsApp</h3>
      <p class="miudo">Carregando…</p>
    </section>
    <section class="bloco">
      <h3>🗂️ Abas</h3>
      <ul class="lista-abas">${E.cats.map((cat, i) => `<li style="--cor:${corCat(cat.id)}">
        <span class="nome">${cat.emoji} ${esc(cat.nome)}</span>
        <button data-acao="cat-mover" data-id="${cat.id}" data-d="-1" ${i === 0 ? 'disabled' : ''} title="Subir">↑</button>
        <button data-acao="cat-mover" data-id="${cat.id}" data-d="1" ${i === E.cats.length - 1 ? 'disabled' : ''} title="Descer">↓</button>
        <button data-acao="cat-editar" data-id="${cat.id}" title="Renomear">✏️</button>
        <button data-acao="cat-apagar" data-id="${cat.id}" title="Apagar aba">🗑</button></li>`).join('')}</ul>
      <button class="bt claro largo" data-acao="nova-aba">＋ Criar nova aba</button>
    </section>
    <section class="bloco">
      <h3>📱 Este celular</h3>
      ${NUVEM ? `<button class="bt claro largo vermelho" data-acao="sair">Sair da conta</button>` : '<p class="aviso">Modo de teste: os pedidos ficam só neste navegador. Para usar de verdade entre dois celulares, ligue o Supabase em <code>js/config.js</code>.</p>'}
      <p class="miudo">Versão ${VERSAO}</p>
    </section>`;
  blocoAtendente();
}
const EXEMPLO_INFO = `Nome da padaria:
Endereço:
Horário: seg a sáb 6h às 20h, dom 6h às 12h

Prazo de encomenda: pelo menos 2 dias antes

Entrega: só no bairro X, taxa R$ ; ou retirada na loja
Sinal: 50% no Pix (chave: ) para confirmar encomendas acima de R$ `;
async function blocoAtendente() {
  const el = $('#bloco-atendente'); if (!el) return;
  let cfg, pausadas = [];
  try { [cfg, pausadas] = await Promise.all([db.atendente(), db.pausadas()]); }
  catch (e) { console.error(e); el.innerHTML = '<h3>🤖 Atendente do WhatsApp</h3><p class="miudo">Não consegui carregar agora.</p>'; return; }
  if (!cfg) { el.innerHTML = '<h3>🤖 Atendente do WhatsApp</h3><p class="miudo">O atendente ainda não foi instalado no banco.</p>'; return; }
  el.innerHTML = `
    <h3>🤖 Atendente do WhatsApp</h3>
    <div class="seg">
      <button type="button" class="${cfg.ligado ? 'sel' : ''}" data-at-ligado="1">✅ Ligado</button>
      <button type="button" class="${cfg.ligado ? '' : 'sel'}" data-at-ligado="0">⏸️ Desligado</button>
    </div>
    <form class="form" id="form-atendente" style="padding:0">
      <label>Tudo o que o atendente precisa saber
        <textarea name="informacoes" rows="12" placeholder="${esc(EXEMPLO_INFO)}">${esc(cfg.informacoes || '')}</textarea></label>
      <p class="miudo">Horários, endereço, prazo de encomenda, entrega, Pix e regras de venda. Os produtos e preços ficam na tela 🧺 Produtos (o atendente lê de lá, inclusive o que acabou). O que não estiver escrito, ele passa para a equipe.</p>
      <label>Quando alguém da equipe responder pelo celular, o atendente fica quieto naquela conversa por (horas)
        <input name="horas_pausa" type="number" min="1" max="72" value="${Number(cfg.horas_pausa) || 4}"></label>
      <button class="bt verde largo" type="submit">💾 Salvar informações</button>
    </form>
    ${pausadas.length ? `<h3>Conversas com a equipe</h3><ul class="lista-abas">${pausadas.map(c => `<li style="--cor:#25d366">
      <span class="nome">${esc(c.nome || '+' + c.telefone)}<br><small class="miudo">${esc(c.motivo_pausa || '')}</small></span>
      <button data-at-reativar="${esc(c.telefone)}" title="Devolver para o atendente" style="width:auto;padding:0 10px">🤖 Devolver</button></li>`).join('')}</ul>` : ''}`;
  el.querySelectorAll('[data-at-ligado]').forEach(b => b.onclick = async () => {
    try { await db.salvarAtendente({ ligado: b.dataset.atLigado === '1' }); toast(b.dataset.atLigado === '1' ? 'Atendente ligado 🤖' : 'Atendente desligado', 'ok'); blocoAtendente(); }
    catch (e) { toast('Não consegui salvar.', 'erro'); }
  });
  el.querySelectorAll('[data-at-reativar]').forEach(b => b.onclick = async () => {
    try { await db.reativar(b.dataset.atReativar); toast('O atendente volta a responder essa conversa.', 'ok'); blocoAtendente(); }
    catch (e) { toast('Não consegui salvar.', 'erro'); }
  });
  $('#form-atendente').onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    try { await db.salvarAtendente({ informacoes: f.informacoes.value, horas_pausa: Math.min(72, Math.max(1, Number(f.horas_pausa.value) || 4)) }); toast('Informações salvas ✅', 'ok'); }
    catch (er) { toast('Não consegui salvar.', 'erro'); }
  };
}
const b64u8 = s => { const r = atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, ch => ch.charCodeAt(0)); };
async function meuEndpoint() {
  try { const r = await navigator.serviceWorker?.getRegistration(); return (await r?.pushManager?.getSubscription())?.endpoint || null; } catch (e) { return null; }
}
async function ligarNotif() {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') { toast('Sem permissão, não dá para avisar.', 'erro'); return desenhar(); }
  if (NUVEM && CFG.VAPID_PUBLIC_KEY) {
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u8(CFG.VAPID_PUBLIC_KEY) });
      const j = sub.toJSON();
      await db.salvarAparelho({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, aparelho: navigator.userAgent.slice(0, 200) });
    } catch (e) { console.error(e); toast('Não consegui ligar os avisos: ' + e.message, 'erro'); return; }
  }
  local('notif', true); bip(); toast('Avisos ligados neste celular 🔔', 'ok'); desenhar();
}
async function desligarNotif() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration(); const sub = await reg?.pushManager?.getSubscription();
    if (sub) { await db.removerAparelho(sub.endpoint); await sub.unsubscribe(); }
  } catch (e) { console.error(e); }
  local('notif', false); toast('Avisos desligados neste celular.'); desenhar();
}
async function testeNotif() {
  bip();
  if (NUVEM) { await db.notificar(null, 'teste'); toast('Teste enviado. Deve chegar em alguns segundos.'); }
  else { const reg = await navigator.serviceWorker?.getRegistration(); if (reg) reg.showNotification('🔔 Teste', { body: 'Os avisos estão funcionando.', icon: 'icones/icone-192.png' }); else toast('🔔 Teste: os avisos estão funcionando.'); }
}
function modalAba(cat) {
  const emoji = cat?.emoji || '📦';
  abrirModal(`
    <div class="m-topo"><h2>${cat ? 'Editar aba' : 'Nova aba'}</h2><button class="x" data-fechar>✕</button></div>
    <form id="form-aba" class="form">
      <label>Nome da aba<input name="nome" value="${esc(cat?.nome || '')}" placeholder="Ex.: Tortas, Kits festa, Pizzas…" maxlength="30"></label>
      <p class="miudo">Escolha um símbolo:</p>
      <div class="emojis">${EMOJIS.map(e => `<button type="button" class="${e === emoji ? 'sel' : ''}" data-emoji="${e}">${e}</button>`).join('')}</div>
      <button class="bt verde grande" type="submit">${cat ? 'Salvar' : 'Criar aba'}</button>
    </form>`);
  let escolhido = emoji;
  const f = $('#form-aba');
  f.querySelectorAll('[data-emoji]').forEach(b => b.onclick = () => { escolhido = b.dataset.emoji; f.querySelectorAll('[data-emoji]').forEach(x => x.classList.toggle('sel', x === b)); });
  setTimeout(() => f.nome.focus(), 50);
  f.onsubmit = async e => {
    e.preventDefault();
    const nome = f.nome.value.trim(); if (!nome) return toast('Dê um nome para a aba.', 'erro');
    try {
      await db.salvarCategoria(cat ? { id: cat.id, nome, emoji: escolhido } : { nome, emoji: escolhido, ordem: E.cats.length });
      fecharModal(); await carregar();
      if (!cat) {
        const nova = E.cats.find(c => c.nome === nome);
        if (nova && E.tela === 'pedidos') E.aba = nova.id;
        if (nova && E.tela === 'produtos') { E.pAba = nova.id; local('paba', nova.id); }
      }
      toast(cat ? 'Aba atualizada ✅' : `Aba "${nome}" criada ✅`, 'ok'); desenhar();
    } catch (er) { console.error(er); toast('Não consegui salvar a aba.', 'erro'); }
  };
}

// ---------------- cliques (um só "ouvinte" para o app todo) ----------------
async function acao(el) {
  const a = el.dataset.acao, id = Number(el.dataset.id);
  const f = E.form;
  const tentar = async (fn, msg) => { try { await fn(); await carregar(); desenhar(); if (E.modalPedido) abrirPedido(E.modalPedido, true); if (msg) toast(msg, 'ok'); } catch (e) { console.error(e); toast('Não deu certo. Confira a internet.', 'erro'); } };
  switch (a) {
    case 'aba': E.aba = el.dataset.aba === 'todos' ? 'todos' : Number(el.dataset.aba); local('aba', E.aba); desenhar(); break;
    case 'filtro': E.filtro = el.dataset.f; desenhar(); break;
    case 'abrir': abrirPedido(id); break;
    case 'itens': case 'ciclo': {
      const ids = el.dataset.ids.split(',').map(Number);
      await tentar(() => db.statusItens(ids, el.dataset.st), el.dataset.st === 'pronto' ? 'Marcado como pronto ✅' : '');
      break;
    }
    case 'entregar': await tentar(() => db.statusPedido(id, 'entregue'), `Pedido #${id} entregue 🤝`); fecharModal(); break;
    case 'reabrir': await tentar(() => db.statusPedido(id, 'aberto'), 'Pedido reaberto'); break;
    case 'cancelar':
      if (!confirm(`Cancelar o pedido #${id}? A produção vai ver como cancelado.`)) return;
      await tentar(() => db.statusPedido(id, 'cancelado'), 'Pedido cancelado'); db.notificar(id, 'cancelado'); break;
    case 'excluir':
      if (!confirm(`Apagar o pedido #${id} de vez? Não tem como desfazer.`)) return;
      fecharModal(); await tentar(() => db.excluirPedido(id), 'Pedido apagado'); break;
    case 'editar': { const p = E.pedidos.find(x => x.id === id); fecharModal(); E.form = formDoPedido(p); E.tela = 'novo'; desenhar(); scrollTo(0, 0); break; }
    case 'nova-aba': modalAba(null); break;
    case 'cat-editar': modalAba(E.cats.find(c => c.id === id)); break;
    case 'cat-mover': {
      const i = E.cats.findIndex(c => c.id === id), j = i + Number(el.dataset.d);
      const lista = [...E.cats];[lista[i], lista[j]] = [lista[j], lista[i]];
      await tentar(() => Promise.all(lista.map((c, k) => db.salvarCategoria({ id: c.id, ordem: k }))));
      break;
    }
    case 'cat-apagar': {
      const cat = E.cats.find(c => c.id === id);
      const abertos = E.pedidos.filter(p => p.status === 'aberto' && p.itens.some(i => i.categoria_id === id && i.status !== 'pronto')).length;
      if (!confirm(`Apagar a aba "${cat.nome}"?${abertos ? `\n\nAtenção: ${abertos} pedido(s) ainda têm itens dessa aba por fazer. Eles continuam aparecendo na aba "Todos".` : ''}`)) return;
      await tentar(() => db.arquivarCategoria(id), 'Aba apagada'); break;
    }
    // produtos
    case 'p-aba': E.pAba = Number(el.dataset.aba); E.pGrupo = ''; local('paba', E.pAba); desenhar(); break;
    case 'p-grupo': E.pGrupo = el.dataset.g; desenhar(); break;
    case 'r-per': E.rPer = el.dataset.p; desenhar(); break;
    case 'r-enviar': {
      const t = textoRelatorio(); if (!t) break;
      if (navigator.share) navigator.share({ text: t }).catch(() => {});
      else { location.href = 'https://wa.me/?text=' + encodeURIComponent(t); }
      break;
    }
    case 'p-tem': {
      const p = E.produtos.find(x => x.id === id), v = el.dataset.v === '1';
      if (!p || p.disponivel === v) break;
      p.disponivel = v; desenhar(); // muda na hora na tela; depois grava
      try { await db.disponibilidade([id], v); toast(v ? `${p.nome}: tem ✅` : `${p.nome}: acabou ❌`, v ? 'ok' : ''); }
      catch (e) { console.error(e); p.disponivel = !v; desenhar(); toast('Não deu certo. Confira a internet.', 'erro'); }
      break;
    }
    case 'p-tudo-tem': {
      const ids = produtosVisiveis().filter(p => !p.disponivel).map(p => p.id);
      if (ids.length) await tentar(() => db.disponibilidade(ids, true), 'Tudo disponível de novo ✅');
      break;
    }
    case 'p-novo': modalProduto(null); break;
    case 'p-editar': modalProduto(E.produtos.find(x => x.id === id)); break;
    case 'ligar-notif': await ligarNotif(); break;
    case 'desligar-notif': await desligarNotif(); break;
    case 'teste-notif': await testeNotif(); break;
    case 'sair': if (confirm('Sair da conta neste celular?')) { await desligarNotif(); await db.sair(); location.reload(); } break;
    // formulário
    case 'dia': f.entrega_data = hojeISO(Number(el.dataset.n)); $('[name=entrega_data]').value = f.entrega_data; el.parentNode.querySelectorAll('.chip').forEach(b => b.classList.toggle('sel', b === el)); break;
    case 'tipo': f.tipo_entrega = el.dataset.t; desenhar(); break;
    case 'item-cat': {
      const it = f.itens[Number(el.dataset.i)]; it.categoria_id = Number(el.dataset.cat);
      el.parentNode.querySelectorAll('.chip').forEach(b => b.classList.toggle('sel', b === el)); break;
    }
    case 'add-item': {
      const ultimo = f.itens[f.itens.length - 1];
      f.itens.push({ categoria_id: ultimo?.categoria_id || E.cats[0]?.id, descricao: '', quantidade: '' });
      redesenharItens(); $(`#itens .item:last-child .qtd`).focus(); break;
    }
    case 'rem-item': f.itens.splice(Number(el.dataset.i), 1); redesenharItens(); break;
    case 'limpar': if (confirm('Apagar tudo o que foi preenchido?')) { E.form = null; desenhar(); } break;
    case 'sair-edicao': E.form = null; E.tela = 'pedidos'; desenhar(); break;
  }
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-tela]'); if (t) return irPara(t.dataset.tela);
  const el = e.target.closest('[data-acao]'); if (el) { e.preventDefault(); acao(el); }
});

// ---------------- entrada ----------------
function telaLogin(erro) {
  $('#app').innerHTML = `
    <div class="login">
      <div class="logo">🥐</div>
      <h1>${esc(CFG.NOME || 'Encomendas')}</h1>
      <p>Entre com o e-mail e a senha da padaria.</p>
      <form id="form-login" class="form">
        <label>E-mail<input name="email" type="email" autocomplete="username" required></label>
        <label>Senha<input name="senha" type="password" autocomplete="current-password" required></label>
        ${erro ? `<p class="aviso vermelho">${esc(erro)}</p>` : ''}
        <button class="bt verde grande" type="submit">Entrar</button>
      </form>
    </div>`;
  $('#form-login').onsubmit = async e => {
    e.preventDefault(); const f = e.target; f.querySelector('button').disabled = true;
    try { await db.entrar(f.email.value.trim(), f.senha.value); iniciar(); } catch (er) { telaLogin(er.message); }
  };
}
function perguntarPapel() {
  if (local('perguntou')) return;
  local('perguntou', true);
  abrirModal(`
    <div class="m-topo"><h2>Bem-vindo! 👋</h2><button class="x" data-fechar>✕</button></div>
    <p>Para que vai ser usado <b>este celular</b>?</p>
    <div class="m-acoes">
      <button class="bt laranja grande" id="papel-producao">👩‍🍳 Ver os pedidos (produção)<small>Liga o aviso de pedido novo</small></button>
      <button class="bt claro grande" id="papel-balcao">🧾 Anotar pedidos (balcão)</button>
    </div>`);
  $('#papel-producao').onclick = async () => { fecharModal(); E.tela = 'pedidos'; local('tela', 'pedidos'); desenhar(); if (estadoNotif().pode) await ligarNotif(); };
  $('#papel-balcao').onclick = () => { fecharModal(); E.tela = 'novo'; desenhar(); };
}
let ouvindo = false;
// No site publicado o app SEMPRE deve estar ligado ao banco. Se a configuração ou a biblioteca não
// carregarem (internet ruim, falha na publicação), avisa e tenta de novo, em vez de abrir vazio em
// "modo de teste" (pedidos feitos assim ficariam só no celular e se perderiam).
function semConexao() {
  document.body.innerHTML = `<div style="min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:24px;text-align:center;font-family:system-ui,sans-serif;background:#fbf5ee;color:#3b2a1a">
    <div style="font-size:56px">🥐</div>
    <h2 style="margin:0">Não consegui carregar o app</h2>
    <p style="margin:0;max-width:300px">Confira se o celular está com internet e toque no botão. Seus pedidos estão guardados, nada foi perdido.</p>
    <button onclick="location.reload()" style="font-size:18px;font-weight:700;padding:14px 28px;border:0;border-radius:14px;background:#e07b16;color:#fff">Tentar de novo</button>
  </div>`;
  setTimeout(() => location.reload(), 15000);
}
async function iniciar() {
  if (!NUVEM && location.hostname.endsWith('github.io')) return semConexao();
  if (NUVEM && !(await db.sessao())) return telaLogin();
  await carregar(true);
  if (!ouvindo) {
    ouvindo = true;
    db.ouvir(recarregarDepois);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) recarregarDepois(); });
    setInterval(recarregarDepois, 60000);
  }
  desenhar();
  perguntarPapel();
}
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(e => console.warn('sw', e));
iniciar();
})();
