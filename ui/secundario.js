// Tela dos monitores extras. Só relógio + janelas deste monitor; o resto fica no principal.
const $ = s => document.querySelector(s);
function el(tag, cls) { const e = document.createElement(tag); if (cls) e.className = cls; return e; }

const fmtHora = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const fmtSemana = new Intl.DateTimeFormat('pt-BR', { weekday: 'long' });
const fmtDia = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long' });
function tick() {
  const d = new Date();
  $('#hora').textContent = fmtHora.format(d);
  const sem = fmtSemana.format(d);
  $('#dia-semana').textContent = sem[0].toUpperCase() + sem.slice(1);
  $('#dia').textContent = fmtDia.format(d);
}
// acorda na virada do minuto (não fica rodando a cada segundo à toa)
let timer = null;
function relogio(ligar) {
  clearTimeout(timer);
  if (!ligar) return;
  tick();
  timer = setTimeout(() => relogio(true), 60000 - (Date.now() % 60000) + 50);
}
relogio(true);

window.nexo.on('janelas', lista => {
  const box = $('#abertas');
  box.textContent = '';
  box.hidden = !lista.length;
  $('#sem-janelas').hidden = lista.length > 0;
  for (const j of lista) {
    const b = el('button', 'janela' + (j.ativa ? ' ativa' : '') + (j.minimizada ? ' minimizada' : ''));
    b.dataset.nome = j.titulo.length > 60 ? j.titulo.slice(0, 57) + '…' : j.titulo;
    if (j.icone) { const img = el('img'); img.src = j.icone; img.alt = ''; b.appendChild(img); }
    else { const l = el('span', 'letra'); l.textContent = (j.app || j.titulo || '?')[0].toUpperCase(); b.appendChild(l); }
    b.addEventListener('click', () => window.nexo.enviar('janela', { acao: 'alternar', hwnd: j.hwnd }));
    b.addEventListener('auxclick', e => { if (e.button === 1) window.nexo.enviar('janela', { acao: 'fechar', hwnd: j.hwnd }); });
    box.appendChild(b);
  }
});
window.nexo.on('modo', m => {
  if (m && m.fundo) $('#fundo').style.backgroundImage = `url("${m.fundo}")`;
  if (m && m.cor) document.documentElement.style.setProperty('--cor', m.cor);
});
window.nexo.on('escondido', () => relogio(false));   // coberto por janela em tela cheia
window.nexo.on('descoberto', () => relogio(true));
