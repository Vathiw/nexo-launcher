// Busca do Nexo: apps, comandos, calculadora, URL/pasta e pesquisa na web.
// Funciona no navegador (window.NexoBusca) e no Node (require) para os testes.
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.NexoBusca = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {

  const normalizar = s => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

  // Comandos fixos (alvo = o que o main abre com shell.openExternal / openPath / acao interna)
  const COMANDOS = [
    { nome: 'Configurações do Windows', extra: 'settings config opcoes', alvo: { tipo: 'url', valor: 'ms-settings:' }, icone: 'engrenagem' },
    { nome: 'Gerenciador de Tarefas', extra: 'task manager processos taskmgr', alvo: { tipo: 'exe', valor: 'taskmgr.exe' }, icone: 'grafico' },
    { nome: 'Bloquear PC', extra: 'lock trancar', alvo: { tipo: 'acao', valor: 'bloquear' }, icone: 'cadeado' },
    { nome: 'Downloads', extra: 'pasta baixados', alvo: { tipo: 'pasta', valor: 'downloads' }, icone: 'pasta' },
    { nome: 'Documentos', extra: 'pasta documents', alvo: { tipo: 'pasta', valor: 'documents' }, icone: 'pasta' },
    { nome: 'Lixeira', extra: 'recycle bin', alvo: { tipo: 'url', valor: 'shell:RecycleBinFolder' }, icone: 'lixeira' },
    { nome: 'Alternar ícones da área de trabalho', extra: 'esconder mostrar icones desktop limpar', alvo: { tipo: 'acao', valor: 'icones' }, icone: 'olho' },
    { nome: 'Aumentar volume', extra: 'volume mais som alto subir aumentar', alvo: { tipo: 'acao', valor: 'volume-mais' }, icone: 'som' },
    { nome: 'Diminuir volume', extra: 'volume menos som baixo baixar abaixar', alvo: { tipo: 'acao', valor: 'volume-menos' }, icone: 'som' },
    { nome: 'Mudo (liga/desliga)', extra: 'mute silenciar volume som calar', alvo: { tipo: 'acao', valor: 'mudo' }, icone: 'som' },
    { nome: 'Só a tela principal', extra: 'monitor desligar segundo tela unica projetar', alvo: { tipo: 'acao', valor: 'tela-principal' }, icone: 'tela' },
    { nome: 'Estender telas (dois monitores)', extra: 'monitor ligar segundo duas telas projetar estender', alvo: { tipo: 'acao', valor: 'telas-estender' }, icone: 'tela' },
    { nome: 'Recarregar lista de apps', extra: 'atualizar apps reindexar', alvo: { tipo: 'acao', valor: 'reindexar' }, icone: 'recarregar' },
    { nome: 'Abrir configuração do Nexo', extra: 'config json nexo preferencias', alvo: { tipo: 'acao', valor: 'config' }, icone: 'engrenagem' },
    { nome: 'Sair do Nexo', extra: 'fechar encerrar quit', alvo: { tipo: 'acao', valor: 'sair' }, icone: 'sair' },
  ];

  // Pontuação: nome igual > começa com > começo de palavra > contém > iniciais > subsequência
  function pontuar(q, nome, extra) {
    const n = normalizar(nome);
    if (!q) return 0;
    if (n === q) return 1000;
    if (n.startsWith(q)) return 800 - n.length;
    const palavras = n.split(/[\s\-_.()]+/).filter(Boolean);
    if (palavras.some(p => p.startsWith(q))) return 600 - n.length;
    if (n.includes(q)) return 400 - n.indexOf(q);
    const iniciais = palavras.map(p => p[0]).join('');
    if (q.length >= 2 && iniciais.startsWith(q)) return 350;
    if (extra) {
      const e = normalizar(extra).split(/\s+/);
      if (e.some(p => p.startsWith(q))) return 300;
    }
    // começos de palavras em sequência (ex.: "vis cod" ou "visstu" -> "visual studio code")
    const juntos = q.replace(/\s+/g, '');
    if (juntos.length >= 3) {
      let resto = juntos;
      for (const p of palavras) {
        if (!resto) break;
        let k = 0;
        while (k < p.length && k < resto.length && p[k] === resto[k]) k++;
        if (k > 0) resto = resto.slice(k);
      }
      if (!resto) return 250;
    }
    return 0;
  }

  // Calculadora segura: só aceita números e operadores; ',' vira '.', '^' vira '**', 'x' vira '*'
  function calcular(texto) {
    let t = (texto || '').trim();
    if (t.startsWith('=')) t = t.slice(1);
    t = t.replace(/(\d)\s*x\s*(\d)/gi, '$1*$2').replace(/,/g, '.').replace(/\^/g, '**').replace(/\s+/g, '');
    if (!t || !/^[\d.+\-*/()%]+$/.test(t)) return null;
    if (!/[+\-*/%]/.test(t.replace(/^-/, '')) && !texto.trim().startsWith('=')) return null; // "123" sozinho não é conta
    t = t.replace(/(\d+(?:\.\d+)?)%/g, '($1/100)');
    try {
      const r = avaliar(t);
      if (typeof r !== 'number' || !isFinite(r)) return null;
      return Math.round(r * 1e10) / 1e10;
    } catch { return null; }
  }

  // Parser recursivo (sem eval): expr = termo (+|- termo)* ; termo = pot (*|/ pot)* ; pot = unario (** pot)?
  function avaliar(s) {
    let i = 0;
    const ver = c => s.startsWith(c, i);
    function numero() {
      const m = /^\d*\.?\d+(e[+-]?\d+)?/i.exec(s.slice(i));
      if (!m) throw new Error('número esperado');
      i += m[0].length;
      return parseFloat(m[0]);
    }
    function primario() {
      if (ver('(')) { i++; const v = expr(); if (!ver(')')) throw new Error(') esperado'); i++; return v; }
      return numero();
    }
    function unario() {
      if (ver('-')) { i++; return -unario(); }
      if (ver('+')) { i++; return unario(); }
      return primario();
    }
    function pot() {
      const b = unario();
      if (ver('**')) { i += 2; return Math.pow(b, pot()); }
      return b;
    }
    function termo() {
      let v = pot();
      for (;;) {
        if (ver('**')) break;
        if (ver('*')) { i++; v *= pot(); }
        else if (ver('/')) { i++; v /= pot(); }
        else break;
      }
      return v;
    }
    function expr() {
      let v = termo();
      for (;;) {
        if (ver('+')) { i++; v += termo(); }
        else if (ver('-')) { i++; v -= termo(); }
        else break;
      }
      return v;
    }
    const v = expr();
    if (i !== s.length) throw new Error('sobrou texto');
    return v;
  }

  function formatarNumero(n) {
    return n.toLocaleString('pt-BR', { maximumFractionDigits: 10 });
  }

  function pareceUrl(t) {
    if (/\s/.test(t)) return null;
    if (/^https?:\/\//i.test(t)) return t;
    if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(t) && /\.[a-z]{2,}(\/|$)/i.test(t)) return 'https://' + t;
    return null;
  }
  const parecePasta = t => /^[a-z]:\\/i.test(t) || /^\\\\/.test(t) || /^%\w+%/.test(t);

  // uso = { [id]: contagem } — apps mais abertos sobem um pouco
  function buscar(texto, apps, uso, limite) {
    limite = limite || 8;
    uso = uso || {};
    const bruto = (texto || '').trim();
    const q = normalizar(bruto);
    if (!q) return [];
    const res = [];

    const conta = calcular(bruto);
    if (conta !== null) res.push({ tipo: 'calc', nome: formatarNumero(conta), sub: 'Enter copia o resultado', valor: String(conta), pontos: 5000 });

    const url = pareceUrl(bruto);
    if (url) res.push({ tipo: 'link', nome: url.replace(/^https?:\/\//, ''), sub: 'Abrir no navegador', alvo: { tipo: 'url', valor: url }, pontos: 4000 });
    if (parecePasta(bruto)) res.push({ tipo: 'link', nome: bruto, sub: 'Abrir pasta/arquivo', alvo: { tipo: 'caminho', valor: bruto }, pontos: 4000 });

    // prefixos de web: "g algo", "yt algo"
    const web = bruto.match(/^(g|yt)\s+(.+)$/i);
    if (web) {
      const yt = web[1].toLowerCase() === 'yt';
      const termo = web[2];
      res.push({
        tipo: 'web', nome: termo, sub: yt ? 'Pesquisar no YouTube' : 'Pesquisar no Google',
        alvo: { tipo: 'url', valor: (yt ? 'https://www.youtube.com/results?search_query=' : 'https://www.google.com/search?q=') + encodeURIComponent(termo) },
        pontos: 4500,
      });
    }

    for (const a of apps || []) {
      const p = pontuar(q, a.nome);
      if (p > 0) res.push({ tipo: 'app', nome: a.nome, sub: 'App', id: a.id, icone: a.icone, alvo: { tipo: 'app', valor: a.id }, pontos: p + Math.min(150, (uso[a.id] || 0) * 15) });
    }
    for (const c of COMANDOS) {
      const p = pontuar(q, c.nome, c.extra);
      if (p > 0) res.push({ tipo: 'cmd', nome: c.nome, sub: 'Comando', icone: c.icone, alvo: c.alvo, pontos: p - 50 + Math.min(150, (uso['cmd:' + c.nome] || 0) * 15) });
    }

    res.sort((a, b) => b.pontos - a.pontos || a.nome.localeCompare(b.nome));
    const final = res.slice(0, limite);
    if (!web) {
      final.push({ tipo: 'web', nome: bruto, sub: 'Pesquisar na web', alvo: { tipo: 'url', valor: 'https://www.google.com/search?q=' + encodeURIComponent(bruto) }, pontos: 0 });
    }
    return final;
  }

  return { buscar, calcular, pontuar, normalizar, pareceUrl, COMANDOS };
});
