// Interface do Nexo (renderer). Fala com o main só via window.nexo (preload).
const $ = s => document.querySelector(s);
const q = $('#q');
const lista = $('#lista');
const B = window.NexoBusca;
const DESK = new URLSearchParams(location.search).get('modo') === 'desktop';
if (DESK) document.body.classList.add('desktop');
const DOCK = new URLSearchParams(location.search).get('modo') === 'dock'; // dock flutuante (mouse na borda de baixo)
if (DOCK) document.body.classList.add('dock-flutuante');

let estado = { config: {}, apps: [], uso: {}, icones: '' };
let resultados = [];
let sel = 0;

// ---------- utilidades ----------
function el(tag, cls, texto) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (texto !== undefined) e.textContent = texto;
  return e;
}
const SVG = {
  engrenagem: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  grafico: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/>',
  cadeado: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  pasta: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  lixeira: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  olho: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  recarregar: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  sair: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  web: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  link: '<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
  calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01"/>',
  sol: '<circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  lua: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
  nuvem: '<path d="M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 18z"/>',
  parcial: '<path d="M8 4.5V3M3.5 9H2M4.6 5.6l-1-1M12.4 5.6l1-1"/><path d="M5.3 11.3a3.5 3.5 0 1 1 6.3-2.7"/><path d="M9 20h9a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6 1.2A3 3 0 0 0 9 20z"/>',
  chuva: '<path d="M7 14h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 14z"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/>',
  raio: '<path d="M7 14h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 14z"/><path d="m12 14-2 4h4l-2 4"/>',
  neblina: '<path d="M4 9h16M3 13h18M5 17h14"/>',
  som: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>',
  tela: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
};
const svg = (nome, cls) => `<svg viewBox="0 0 24 24" class="${cls || ''}">${SVG[nome] || SVG.web}</svg>`;

// ---------- relógio ----------
const fmtHora = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const fmtSemana = new Intl.DateTimeFormat('pt-BR', { weekday: 'long' });
const fmtDia = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long' });
let timerRelogio = null;
function tickRelogio() {
  const d = new Date();
  $('#hora').textContent = fmtHora.format(d);
  const sem = fmtSemana.format(d);
  $('#dia-semana').textContent = sem[0].toUpperCase() + sem.slice(1);
  $('#dia').textContent = fmtDia.format(d);
}

// ---------- sistema ----------
const GB = b => (b / 1024 ** 3).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
function medidor(k, pct, texto) {
  const m = document.querySelector(`.medidor[data-k="${k}"]`);
  if (!m) return;
  pct = Math.max(0, Math.min(100, pct));
  m.querySelector('i').style.width = pct + '%';
  m.querySelector('.valor').textContent = texto !== undefined ? texto : Math.round(pct) + '%';
  m.classList.toggle('alto', pct >= 90);
}
function formatarUptime(s) {
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}min` : `${m}min`;
}
window.nexo.on('sistema', s => {
  medidor('cpu', s.cpu);
  medidor('ram', 100 * s.ram.usada / s.ram.total);
  if (s.disco) medidor('disco', 100 * (1 - s.disco.livre / s.disco.total));
  $('#ram-detalhe').textContent = `RAM ${GB(s.ram.usada)} de ${GB(s.ram.total)} GB · C: ${s.disco ? GB(s.disco.livre) + ' GB livres' : '–'} · ligado há ${formatarUptime(s.uptime)}`;
});
window.nexo.on('gpu', v => medidor('gpu', v));

// ---------- mídia ----------
const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
let midia = null, midiaEm = 0, timerMidia = null;
function desenharProgresso() {
  if (!midia || !midia.ativo || !midia.dur) { $('#m-progresso i').style.width = '0'; $('#m-pos').textContent = '0:00'; $('#m-dur').textContent = '0:00'; return; }
  const pos = Math.min(midia.dur, midia.pos + (midia.tocando ? (Date.now() - midiaEm) / 1000 : 0));
  $('#m-progresso i').style.width = (100 * pos / midia.dur) + '%';
  $('#m-pos').textContent = mmss(pos);
  $('#m-dur').textContent = mmss(midia.dur);
}
window.nexo.on('midia', m => {
  midia = m; midiaEm = Date.now();
  const card = $('#w-midia');
  card.classList.toggle('inativo', !m.ativo);
  $('#m-titulo').textContent = m.ativo ? (m.titulo || 'Sem título') : 'Nada tocando';
  $('#m-artista').textContent = m.ativo ? (m.artista || nomeDoApp(m.app)) : 'Dê play no Spotify, YouTube…';
  const capa = $('#capa');
  if (m.ativo && m.capaUrl) { capa.style.backgroundImage = `url("${m.capaUrl}")`; capa.classList.add('com-imagem'); }
  else { capa.style.backgroundImage = ''; capa.classList.remove('com-imagem'); }
  $('#m-play').innerHTML = m.tocando
    ? '<svg viewBox="0 0 24 24"><path d="M7 5h3v14H7zM14 5h3v14h-3z"/></svg>'
    : '<svg viewBox="0 0 24 24"><path d="M7 5v14l12-7z"/></svg>';
  desenharProgresso();
});
function nomeDoApp(id) {
  if (!id) return '';
  const a = estado.apps.find(x => x.id === id || x.id.toLowerCase().includes(id.toLowerCase().replace(/\.exe$/, '')));
  return a ? a.nome : id.replace(/\.exe$/i, '').replace(/^.*[\\!]/, '');
}
document.querySelectorAll('.controles button').forEach(b => b.addEventListener('click', () => window.nexo.enviar('midia', b.dataset.cmd)));

// ---------- clima ----------
const CLIMA = [
  [[0], 'Céu limpo', 'sol'], [[1], 'Predomínio de sol', 'parcial'], [[2], 'Parcialmente nublado', 'parcial'],
  [[3], 'Nublado', 'nuvem'], [[45, 48], 'Neblina', 'neblina'], [[51, 53, 55, 56, 57], 'Garoa', 'chuva'],
  [[61], 'Chuva fraca', 'chuva'], [[63], 'Chuva', 'chuva'], [[65], 'Chuva forte', 'chuva'], [[66, 67], 'Chuva congelante', 'chuva'],
  [[71, 73, 75, 77], 'Neve', 'nuvem'], [[80], 'Pancadas fracas', 'chuva'], [[81], 'Pancadas de chuva', 'chuva'],
  [[82], 'Pancadas fortes', 'chuva'], [[85, 86], 'Neve', 'nuvem'], [[95], 'Trovoadas', 'raio'], [[96, 99], 'Trovoadas com granizo', 'raio'],
];
window.nexo.on('clima', c => {
  const [, desc, ic] = CLIMA.find(([cs]) => cs.includes(c.codigo)) || [0, '—', 'nuvem'];
  const icone = ic === 'sol' && !c.dia ? 'lua' : ic;
  $('#c-cidade').textContent = c.cidade;
  $('#c-icone').innerHTML = svg(icone);
  $('#c-temp').textContent = `${c.temp}°`;
  $('#c-desc').textContent = `${desc} · sensação ${c.sensacao}°`;
  $('#c-extra').textContent = `Máx ${c.max}° · Mín ${c.min}°` + (c.chuva !== null ? ` · chuva ${c.chuva}%` : '') + ` · umidade ${c.umidade}%`;
});

// ---------- nota ----------
let timerNota = null;
$('#nota').addEventListener('input', () => {
  clearTimeout(timerNota);
  timerNota = setTimeout(() => window.nexo.enviar('nota', $('#nota').value), 400);
});
$('#nota').addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); q.focus(); } });

// ---------- ícones ----------
function iconeDe(item, tamanhoCls) {
  const box = el('div', 'ic');
  if (item.tipo === 'janela') {
    if (item.iconeUrl) { const img = el('img'); img.src = item.iconeUrl; img.alt = ''; box.appendChild(img); }
    else { box.className = 'ic letra'; box.textContent = (item.nome || '?')[0].toUpperCase(); }
  } else if (item.icone && (item.tipo === 'app' || item.id)) {
    const img = el('img');
    img.src = estado.icones + item.icone;
    img.alt = '';
    img.onerror = () => { box.className = 'ic letra'; box.textContent = (item.nome || '?')[0].toUpperCase(); };
    box.appendChild(img);
  } else if (item.tipo === 'app') {
    box.className = 'ic letra'; box.textContent = (item.nome || '?')[0].toUpperCase();
  } else {
    box.className = 'ic vetor';
    box.innerHTML = svg(item.icone || (item.tipo === 'calc' ? 'calc' : item.tipo === 'link' ? 'link' : 'web'));
  }
  if (tamanhoCls) box.classList.add(tamanhoCls);
  return box;
}

// ---------- dock ----------
function desenharDock() {
  const dock = $('#fixos');
  dock.textContent = '';
  const fixados = (estado.config.fixados || [])
    .map(n => estado.apps.find(a => a.nome.toLowerCase() === n.toLowerCase()))
    .filter(Boolean);
  fixadosDock = fixados;
  if (!fixados.length) { dock.appendChild(el('span', 'vazio', editando ? 'Clique em “+ Adicionar app”' : 'Clique direito aqui para editar o dock')); return; }
  for (const a of fixados) {
    const b = el('button');
    b.dataset.nome = a.nome;
    b.draggable = editando;
    if (a.icone) { const img = el('img'); img.src = estado.icones + a.icone; img.alt = a.nome; b.appendChild(img); }
    else b.appendChild(el('span', 'letra', a.nome[0].toUpperCase()));
    const abrirNovo = () => window.nexo.enviar('abrir', { tipo: 'app', nome: a.nome, id: a.id, alvo: { tipo: 'app', valor: a.id } });
    const x = el('span', 'x', '×');
    x.title = 'Tirar do dock';
    x.addEventListener('click', e => { e.stopPropagation(); alternarFixado(a.nome); });
    b.appendChild(x);
    ligarArrasto(b, a.nome);
    b.addEventListener('click', e => {
      if (editando) return;
      const js = janelasDe(a);
      if (!js.length || e.shiftKey) return abrirNovo();              // fechado (ou Shift+clique): abre
      // aberto: como na barra do Windows — alterna; com várias janelas, vai passando por elas
      const iAtiva = js.findIndex(j => j.ativa);
      const alvo = js.length > 1 && iAtiva >= 0 ? js[(iAtiva + 1) % js.length] : js[0];
      window.nexo.enviar('janela', { acao: 'alternar', hwnd: alvo.hwnd });
    });
    b.addEventListener('auxclick', e => { if (e.button === 1 && !editando) abrirNovo(); }); // botão do meio: nova janela
    dock.appendChild(b);
  }
  marcarAbertos();
}

// Liga janela aberta <-> app fixado pelo nome do executável (Discord.exe <-> "Discord")
var fixadosDock = [];
var janelas = []; // janelas abertas (preenchido pelo main); var para existir antes de qualquer desenho
const APELIDOS = { explorer: 'explorador de arquivos', code: 'visual studio code', leagueclientux: 'league of legends', leagueclient: 'league of legends', riotclientux: 'riot client', steamwebhelper: 'steam', steam: 'steam', notepad: 'bloco de notas', windowsterminal: 'terminal' };
const norm = t => (t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
function combina(app, j) {
  const exe = (j.app || '').toLowerCase();
  if (!exe) return false;
  const nome = norm(app.nome), id = (app.id || '').toLowerCase();
  if (APELIDOS[exe] && nome === APELIDOS[exe]) return true;
  if (exe === 'explorer') return false; // explorer só pelo apelido (senão casa com tudo)
  if (id.endsWith('\\' + exe + '.exe') || id.endsWith('.' + exe)) return true;
  const e = norm(exe);
  return e.length >= 4 && (nome === e || nome.split(' ').includes(e) || nome.replace(/ /g, '') === e.replace(/ /g, ''));
}
const janelasDe = app => janelas.filter(j => combina(app, j));
function marcarAbertos() {
  const botoes = $('#fixos').querySelectorAll('button');
  fixadosDock.forEach((a, i) => {
    const js = janelasDe(a), b = botoes[i];
    if (!b) return;
    b.classList.toggle('aberto', js.length > 0);
    b.classList.toggle('ativa', js.some(j => j.ativa));
    b.classList.toggle('varias', js.length > 1);
  });
}

// ---------- busca ----------
function destacarNome(nome, consulta) {
  const frag = document.createDocumentFragment();
  const n = B.normalizar(nome), c = B.normalizar(consulta);
  const i = c ? n.indexOf(c) : -1;
  if (i < 0 || nome.length !== n.length) { frag.append(nome); return frag; }
  frag.append(nome.slice(0, i));
  frag.append(el('b', '', nome.slice(i, i + c.length)));
  frag.append(nome.slice(i + c.length));
  return frag;
}
const ROTULO = { app: 'App', cmd: 'Comando', calc: 'Calculadora', web: 'Web', link: 'Abrir', janela: 'Janela' };
// busca + janelas abertas (ir direto para elas) + saídas de áudio + pastas recentes
function buscarTudo(texto) {
  const res = B.buscar(texto, estado.apps, estado.uso, 8);
  const qn = B.normalizar(texto);
  if (editando || qn.length < 2) return res;
  const fallback = res.filter(r => r.tipo === 'web' && r.pontos === 0);
  const jans = [];
  for (const j of janelas || []) {
    const nomeApp = APELIDOS[(j.app || '').toLowerCase()] || j.app || '';
    const p = Math.max(B.pontuar(qn, j.titulo), B.pontuar(qn, nomeApp));
    if (p >= 300) jans.push({ tipo: 'janela', nome: j.titulo, sub: 'Janela aberta' + (nomeApp ? ' · ' + nomeApp : ''), hwnd: j.hwnd, iconeUrl: j.icone, pontos: p + 100 });
  }
  const extra = jans.sort((a, b) => b.pontos - a.pontos).slice(0, 3);
  for (const a of estado.audios || []) {
    const nome = 'Saída de áudio: ' + a.nome;
    const p = B.pontuar(qn, nome, 'som audio saida fone headset caixa alto falante trocar');
    if (p > 0) extra.push({ tipo: 'cmd', nome, sub: a.padrao ? 'Em uso agora' : 'Trocar para esta saída', icone: 'som', alvo: { tipo: 'acao', valor: 'audio:' + a.id }, pontos: p - 40 });
  }
  const pedeRecentes = B.pontuar(qn, 'Pastas recentes') > 0 || B.pontuar(qn, 'Acesso rapido') > 0;
  for (const r of estado.recentes || []) {
    const p = B.pontuar(qn, r.nome);
    if (p > 0 || pedeRecentes) extra.push({ tipo: 'link', nome: r.nome, sub: (r.origem === 'rapido' ? 'Acesso rápido · ' : 'Pasta recente · ') + r.caminho, icone: 'pasta', alvo: { tipo: 'caminho', valor: r.caminho }, pontos: (p || 200) - 60 });
  }
  return res.filter(r => !fallback.includes(r)).concat(extra).sort((a, b) => b.pontos - a.pontos).slice(0, 8).concat(fallback);
}
function desenharResultados() {
  const texto = q.value;
  const temBusca = texto.trim().length > 0;
  $('#widgets').hidden = temBusca && !DESK;
  $('#resultados').hidden = !temBusca;
  if (!temBusca) { resultados = []; return; }
  resultados = buscarTudo(texto);
  sel = Math.min(sel, resultados.length - 1);
  lista.textContent = '';
  const fixados = new Set((estado.config.fixados || []).map(s => s.toLowerCase()));
  resultados.forEach((r, i) => {
    const li = el('li', (i === sel ? 'sel ' : '') + r.tipo);
    li.appendChild(iconeDe(r));
    const txt = el('div', 'txt');
    const nome = el('span', 'nome');
    nome.appendChild(r.tipo === 'calc' ? document.createTextNode(r.nome) : destacarNome(r.nome, texto.replace(/^(g|yt)\s+/i, '')));
    txt.appendChild(nome);
    if (r.tipo !== 'app') txt.appendChild(el('span', 'sub', r.sub));
    li.appendChild(txt);
    const tipo = el('span', 'tipo');
    if (r.tipo === 'app' && fixados.has(r.nome.toLowerCase())) tipo.appendChild(el('span', 'fixado', '● no dock'));
    const verbo = editando ? (fixados.has((r.nome || '').toLowerCase()) ? 'tirar' : 'fixar') : (r.tipo === 'calc' ? 'copiar' : r.tipo === 'janela' ? 'ir' : 'abrir');
    tipo.appendChild(document.createTextNode(i === sel && (!editando || r.tipo === 'app') ? '↵ ' + verbo : ROTULO[r.tipo]));
    li.appendChild(tipo);
    li.addEventListener('mousemove', () => { if (sel !== i) { sel = i; desenharResultados(); } });
    li.addEventListener('click', () => executar(r));
    li.addEventListener('contextmenu', e => { e.preventDefault(); if (r.tipo === 'app') alternarFixado(r.nome); });
    lista.appendChild(li);
  });
  const s = lista.children[sel];
  if (s) s.scrollIntoView({ block: 'nearest' });
}
function executar(r) {
  if (!r) return;
  if (editando) { if (r.tipo === 'app') { alternarFixado(r.nome); q.select(); } return; }
  if (r.tipo === 'janela') { window.nexo.enviar('janela', { acao: 'ativar', hwnd: r.hwnd }); return; }
  if (r.tipo === 'calc') {
    window.nexo.enviar('copiar', r.valor);
    const sub = lista.querySelector('li.sel .sub');
    if (sub) sub.textContent = 'Copiado!';
    return;
  }
  window.nexo.enviar('abrir', r);
  if (r.id) estado.uso[r.id] = (estado.uso[r.id] || 0) + 1;
}
async function alternarFixado(nome) {
  estado.config.fixados = await window.nexo.fixar(nome);
  desenharDock();
  desenharResultados();
}

q.addEventListener('input', () => { sel = 0; desenharResultados(); });
q.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown') { e.preventDefault(); if (resultados.length) { sel = (sel + 1) % resultados.length; desenharResultados(); } }
  else if (e.key === 'ArrowUp') { e.preventDefault(); if (resultados.length) { sel = (sel - 1 + resultados.length) % resultados.length; desenharResultados(); } }
  else if (e.key === 'Enter') {
    e.preventDefault();
    const r = resultados[sel];
    if (e.ctrlKey && r && r.tipo === 'app') alternarFixado(r.nome);
    else executar(r);
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    e.preventDefault();
    if (DESK && [...document.querySelectorAll('.menu')].some(m => !m.hidden)) { fecharMenus(); return; }
    if (editando && !q.value) { sairEdicao(); return; }
    if (q.value) { q.value = ''; desenharResultados(); q.focus(); }
    else window.nexo.enviar('esconder');
  } else if (document.activeElement !== q && document.activeElement !== $('#nota') && e.key.length === 1 && !e.ctrlKey && !e.altKey) {
    q.focus(); // digitar em qualquer lugar vai para a busca
  }
});

// ---------- ciclo de vida ----------
function aplicarEstado(s) {
  estado = { ...estado, ...s };
  if (s.modo) aplicarModo(s.modo);
  if (estado.config.cor) document.documentElement.style.setProperty('--cor', estado.config.cor);
  if (estado.config.atalho) $('#atalho').textContent = estado.config.atalho.replace('Control', 'Ctrl').replace(/\+/g, ' ');
  if (document.activeElement !== $('#nota') && typeof s.nota === 'string') $('#nota').value = s.nota;
  desenharDock();
}
window.nexo.on('mostrar', s => {
  aplicarEstado(s);
  q.value = ''; sel = 0; desenharResultados();
  tickRelogio();
  clearInterval(timerRelogio); timerRelogio = setInterval(tickRelogio, 1000);
  clearInterval(timerMidia); timerMidia = setInterval(desenharProgresso, 1000);
  document.body.classList.remove('visivel');
  requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.add('visivel')));
  q.focus();
});
window.nexo.on('escondido', () => {
  clearInterval(timerRelogio); clearInterval(timerMidia);
  if (!DESK) document.body.classList.remove('visivel');
});
window.nexo.on('descoberto', () => {
  tickRelogio();
  clearInterval(timerRelogio); timerRelogio = setInterval(tickRelogio, 1000);
  clearInterval(timerMidia); timerMidia = setInterval(desenharProgresso, 1000);
});

// ---------- modo área de trabalho ----------
window.nexo.on('foco', () => { document.body.classList.add('elevado'); q.focus(); q.select(); });
window.nexo.on('desfoco', () => {
  document.body.classList.remove('elevado');
  fecharMenus();
  if (editando) sairEdicao(true);
  if (q.value) { q.value = ''; desenharResultados(); }
});

// janelas abertas (a "barra de tarefas" do Nexo)
// (janelas declarado lá em cima)
function desenharJanelas() {
  const box = $('#abertas');
  const soltas = janelas.filter(j => !fixadosDock.some(a => combina(a, j)));
  box.hidden = !soltas.length;
  box.textContent = '';
  marcarAbertos();
  for (const j of soltas) {
    const b = el('button', 'janela' + (j.ativa ? ' ativa' : '') + (j.minimizada ? ' minimizada' : ''));
    b.dataset.nome = j.titulo.length > 60 ? j.titulo.slice(0, 57) + '…' : j.titulo;
    if (j.icone) { const img = el('img'); img.src = j.icone; img.alt = ''; b.appendChild(img); }
    else b.appendChild(el('span', 'letra', (j.app || j.titulo || '?')[0].toUpperCase()));
    const app = editando ? appDaJanela(j) : null;
    if (app) {
      const mais = el('span', 'x mais', '+');
      mais.title = 'Fixar ' + app.nome + ' no dock';
      mais.addEventListener('click', e => { e.stopPropagation(); alternarFixado(app.nome); });
      b.appendChild(mais);
    } else if (editando) b.classList.add('nao-fixavel');
    b.addEventListener('click', () => { if (!editando) window.nexo.enviar('janela', { acao: 'alternar', hwnd: j.hwnd }); });
    b.addEventListener('auxclick', e => { if (e.button === 1 && !editando) window.nexo.enviar('janela', { acao: 'fechar', hwnd: j.hwnd }); });
    box.appendChild(b);
  }
}
window.nexo.on('janelas', l => { janelas = l; desenharJanelas(); });

// botões do canto (barra do Windows, energia, menu do Nexo)
let modo = {};
function aplicarModo(m) {
  if (!m || !m.desktop) return;
  modo = { ...modo, ...m };
  $('#acoes').hidden = false;
  if (modo.fundo) $('#fundo').style.backgroundImage = `url("${modo.fundo}")`;
  $('#aviso-shell').hidden = !modo.shell;
  $('#b-barra').hidden = !!modo.shell;
  $('#b-barra').classList.toggle('ligado', !modo.barraOculta);
  $('#i-voltar').hidden = !modo.shell;
  $('#i-sair').hidden = !!modo.shell;
  if (modo.shellNoLogin !== undefined) {
    $('#i-shell-ligar').hidden = modo.shellNoLogin;
    $('#i-shell-desligar').hidden = !modo.shellNoLogin;
  }
}
window.nexo.on('modo', aplicarModo);

function fecharMenus() {
  document.querySelectorAll('.menu').forEach(m => { m.hidden = true; });
  document.querySelectorAll('.menu [data-confirmar]').forEach(b => { if (b.dataset.texto) { b.textContent = b.dataset.texto; b.classList.remove('confirmando'); } });
}
$('#b-barra').addEventListener('click', () => window.nexo.enviar('acao', 'barra'));
for (const [botao, menu] of [['#b-energia', '#m-energia'], ['#b-nexo', '#m-nexo']]) {
  $(botao).addEventListener('click', e => {
    e.stopPropagation();
    const abrir = $(menu).hidden;
    fecharMenus();
    $(menu).hidden = !abrir;
  });
}
document.querySelectorAll('.menu button').forEach(b => b.addEventListener('click', e => {
  e.stopPropagation();
  if (b.hasAttribute('data-confirmar') && !b.classList.contains('confirmando')) {
    b.dataset.texto = b.textContent;
    b.textContent = 'Clique de novo para confirmar';
    b.classList.add('confirmando');
    return;
  }
  fecharMenus();
  if (b.dataset.acao === 'editar-dock') return entrarEdicao();
  window.nexo.enviar('acao', b.dataset.acao);
}));

// ---------- editar o dock ----------
// Clique direito no dock (ou ⚙ > Editar dock): × tira, arrastar reordena, + fixa janela aberta,
// "+ Adicionar app" usa a busca (Enter fixa/tira).
var editando = false;
const DICA_NORMAL = $('#dica-busca').innerHTML;
function entrarEdicao() {
  if (editando) return;
  editando = true;
  document.body.classList.add('editando-dock');
  if (DESK) window.nexo.enviar('acao', 'elevar');
  $('#dica-busca').innerHTML = 'Editando o dock · <kbd>Enter</kbd> ou clique fixa/tira o app · <kbd>Esc</kbd> termina';
  desenharDock(); desenharJanelas(); desenharResultados();
}
function sairEdicao(jaAbaixou) {
  if (!editando) return;
  editando = false;
  document.body.classList.remove('editando-dock');
  $('#dica-busca').innerHTML = DICA_NORMAL;
  desenharDock(); desenharJanelas();
  if (q.value) { q.value = ''; desenharResultados(); }
  if (DESK && !jaAbaixou) window.nexo.enviar('esconder');
}
function appDaJanela(j) {
  return estado.apps.find(a => norm(a.nome) === norm(APELIDOS[(j.app || '').toLowerCase()] || '')) || estado.apps.find(a => combina(a, j)) || null;
}
let arrastando = null;
function ligarArrasto(b, nome) {
  const limpar = () => document.querySelectorAll('#fixos .antes, #fixos .depois').forEach(x => x.classList.remove('antes', 'depois'));
  const depois = (e) => { const r = b.getBoundingClientRect(); return e.clientX > r.left + r.width / 2; };
  b.addEventListener('dragstart', e => {
    if (!editando) { e.preventDefault(); return; }
    arrastando = nome; b.classList.add('arrastando');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', nome);
  });
  b.addEventListener('dragend', () => { arrastando = null; b.classList.remove('arrastando'); limpar(); });
  b.addEventListener('dragover', e => {
    if (!arrastando || arrastando === nome) return;
    e.preventDefault();
    limpar(); b.classList.add(depois(e) ? 'depois' : 'antes');
  });
  b.addEventListener('drop', e => {
    e.preventDefault(); limpar();
    if (!arrastando || arrastando === nome) return;
    const nomes = fixadosDock.map(a => a.nome).filter(n => n !== arrastando);
    nomes.splice(nomes.indexOf(nome) + (depois(e) ? 1 : 0), 0, arrastando);
    salvarOrdem(nomes);
  });
}
async function salvarOrdem(nomes) {
  // mantém no fim os fixados que não estão na lista de apps agora (não somem por estarem desinstalados/sem índice)
  const vis = new Set(nomes.map(n => n.toLowerCase()));
  const resto = (estado.config.fixados || []).filter(n => !vis.has(n.toLowerCase()) && !fixadosDock.some(a => a.nome.toLowerCase() === n.toLowerCase()));
  estado.config.fixados = await window.nexo.salvarFixados([...nomes, ...resto]);
  desenharDock();
}
$('#dock').addEventListener('contextmenu', e => { e.preventDefault(); entrarEdicao(); });
$('#b-dock-pronto').addEventListener('click', () => sairEdicao());
$('#b-dock-add').addEventListener('click', () => { q.focus(); q.select(); if (!q.value) q.placeholder = 'Digite o nome do app para fixar…'; });
q.addEventListener('blur', () => { if (!editando) q.placeholder = PLACEHOLDER; });
const PLACEHOLDER = q.placeholder;
document.addEventListener('click', () => fecharMenus());
window.nexo.on('apps', apps => { estado.apps = apps; desenharDock(); if (q.value) desenharResultados(); });
window.nexo.on('audios', l => { estado.audios = l; if (q.value) desenharResultados(); });
window.nexo.on('recentes', l => { estado.recentes = l; if (q.value) desenharResultados(); });
window.nexo.on('fixados', l => { estado.config.fixados = l; desenharDock(); desenharJanelas(); if (q.value) desenharResultados(); });

// ---------- dock flutuante (janela própria, aparece com o mouse na borda de baixo) ----------
if (DOCK) {
  const medir = () => { const r = $('#painel').getBoundingClientRect(); window.nexo.enviar('dock-tamanho', { w: r.width, h: r.height }); };
  new ResizeObserver(medir).observe($('#painel'));
  window.nexo.on('dock-abrir', () => { medir(); requestAnimationFrame(() => document.body.classList.add('dock-aberto')); });
  window.nexo.on('dock-fechar', () => { document.body.classList.remove('dock-aberto'); if (editando) sairEdicao(true); });
}

window.nexo.estado().then(s => { aplicarEstado(s); tickRelogio(); });
