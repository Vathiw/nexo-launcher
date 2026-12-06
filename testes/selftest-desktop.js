// Autoteste do modo área de trabalho: `npx electron . --selftest` com "modo": "desktop".
const fs = require('fs');
const path = require('path');
const { screen } = require('electron');

module.exports = async function selftest(ctx) {
  const { app, win, BASE, indexarApps, log, estado, elevar, abaixar, w32, hwnd, atalho, globalShortcut, secundarias } = ctx;
  const SHOTS = path.join(BASE, 'testes', 'shots');
  fs.mkdirSync(SHOTS, { recursive: true });
  const esperar = ms => new Promise(r => setTimeout(r, ms));
  const js = code => win.webContents.executeJavaScript(code, true);
  const rel = { inicio: new Date().toISOString(), modo: 'desktop', checks: [], shots: [] };
  const check = (nome, ok, info) => { rel.checks.push({ nome, ok: !!ok, info }); log(`${ok ? 'OK ' : 'FALHA'} ${nome}${info !== undefined ? ' — ' + JSON.stringify(info) : ''}`); };
  async function foto(nome) {
    await esperar(400);
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(SHOTS, nome + '.png'), img.toPNG());
    rel.shots.push(nome);
  }
  async function digitar(texto) {
    await js(`(() => { const q = document.querySelector('#q'); q.value = ${JSON.stringify(texto)}; q.dispatchEvent(new Event('input')); })()`);
    await esperar(150);
  }

  try {
    await new Promise(r => win.webContents.once('did-finish-load', r));
    await esperar(1500);
    if (!estado().apps.length) await indexarApps();
    check('atalho global registrado', atalho && globalShortcut.isRegistered(atalho), atalho);

    const d = screen.getPrimaryDisplay().bounds, b = win.getBounds();
    check('cobre a tela inteira', b.x === d.x && b.y === d.y && b.width === d.width && b.height === d.height, { b, d });
    check('janela visível', win.isVisible(), { min: win.isMinimized(), vis: win.isVisible(), focusable: win.isFocusable() });

    // fica no fundo mesmo se algo tentar trazê-la para frente
    win.moveTop();
    await esperar(200);
    check('continua no fundo depois de moveTop()', !w32.temJanelaAbaixo(hwnd()), w32.temJanelaAbaixo(hwnd()));

    // monitores extras: uma janela por monitor, cobrindo ele inteiro, no fundo, com papel de parede e relógio
    const extras = screen.getAllDisplays().filter(x => x.id !== screen.getPrimaryDisplay().id);
    for (let i = 0; i < 40 && [...secundarias.values()].filter(x => x.pronta).length < extras.length; i++) await esperar(250);
    check('uma tela do Nexo por monitor extra', secundarias.size === extras.length, { monitores: extras.length + 1, secundarias: secundarias.size });
    for (const dx of extras) {
      const s2 = secundarias.get(dx.id);
      if (!s2) continue;
      const b2 = s2.win.getBounds();
      check(`monitor extra ${dx.bounds.x},${dx.bounds.y}: cobre e está visível`, s2.win.isVisible() && b2.x === dx.bounds.x && b2.y === dx.bounds.y && b2.width === dx.bounds.width && b2.height === dx.bounds.height, { b2, d: dx.bounds });
      s2.win.moveTop(); await esperar(200);
      check(`monitor extra ${dx.bounds.x},${dx.bounds.y}: continua no fundo`, !w32.temJanelaAbaixo(s2.hwnd), w32.temJanelaAbaixo(s2.hwnd));
      await esperar(600);
      const t2 = await s2.win.webContents.executeJavaScript(`({ hora: document.querySelector('#hora').textContent, fundo: getComputedStyle(document.querySelector('#fundo')).backgroundImage.slice(0, 30), dock: document.querySelectorAll('#abertas button').length, vazio: !document.querySelector('#sem-janelas').hidden })`, true);
      const reaisAqui = w32.janelasDaBarra().filter(j => j.monitor && j.monitor.x === dx.bounds.x && j.monitor.y === dx.bounds.y).length;
      check(`monitor extra ${dx.bounds.x},${dx.bounds.y}: relógio, fundo e janelas dele`, /^\d\d:\d\d$/.test(t2.hora) && /url\(/.test(t2.fundo) && t2.dock === reaisAqui, { ...t2, reaisAqui });
      const img = await s2.win.webContents.capturePage();
      fs.writeFileSync(path.join(SHOTS, `d0-monitor-${dx.bounds.x}.png`), img.toPNG());
    }

    for (let i = 0; i < 40; i++) { const e = estado(); if (e.clima && e.ultimaGpu !== null) break; await esperar(250); }
    await esperar(2500);
    const tela = await js(`({
      hora: document.querySelector('#hora').textContent,
      cpu: document.querySelector('.medidor[data-k=cpu] .valor').textContent,
      temp: document.querySelector('#c-temp').textContent,
      fundo: getComputedStyle(document.querySelector('#fundo')).backgroundImage.slice(0, 60),
      acoes: !document.querySelector('#acoes').hidden,
      fixos: [...document.querySelectorAll('#fixos button img')].filter(i => i.naturalWidth > 0).length,
      abertas: [...document.querySelectorAll('#abertas button')].map(x => ({ nome: x.dataset.nome, img: !!(x.querySelector('img') && x.querySelector('img').naturalWidth) })),
      noFixado: janelas.filter(j => fixadosDock.some(a => combina(a, j))).map(j => j.app),
      fixosAbertos: [...document.querySelectorAll('#fixos button.aberto')].map(b => b.dataset.nome),
    })`);
    const reais = w32.janelasDaBarra();
    check('relógio', /^\d\d:\d\d$/.test(tela.hora), tela.hora);
    check('CPU/clima preenchidos', /%$/.test(tela.cpu) && /\d°/.test(tela.temp), [tela.cpu, tela.temp]);
    check('papel de parede aplicado', /url\(/.test(tela.fundo), tela.fundo);
    check('botões do canto visíveis', tela.acoes);
    check('dock: apps fixados com ícone', tela.fixos >= 3, tela.fixos);
    check('dock: toda janela aberta aparece uma vez (solta ou no ícone fixado)', tela.abertas.length + tela.noFixado.length === reais.length && tela.abertas.every(a => a.img), { soltas: tela.abertas.map(a => a.nome), noFixado: tela.noFixado, reais: reais.map(r => w32.nomeExe(r.exe)) });
    const temDiscord = reais.some(r => /discord/i.test(r.exe));
    check('dock: Discord aberto marca o ícone fixado (sem duplicar)', !temDiscord || (tela.fixosAbertos.includes('Discord') && !tela.abertas.some(a => /discord/i.test(a.nome))), tela.fixosAbertos);
    await foto('d1-area-de-trabalho');

    // Ctrl+Space: vem para frente e foca a busca; Esc volta para o fundo
    const antes = w32.foreground();
    elevar();
    await esperar(400);
    if (w32.pcBloqueado()) log('AVISO PC bloqueado: o Windows não deixa ninguém pegar o foco; checando só o estado');
    check('Ctrl+Space traz para frente', (w32.pcBloqueado() || w32.foreground() === hwnd()) && estado().elevado, { fg: w32.foreground(), meu: hwnd(), secundarias: [...secundarias.values()].map(x => x.hwnd), elevado: estado().elevado });
    check('busca focada', await js(`document.activeElement.id === 'q'`));
    await digitar('bra');
    const r = await js(`[...document.querySelectorAll('#lista li .nome')].map(n => n.textContent)`);
    check('busca funciona e widgets continuam', r[0] === 'Brave' && await js(`!document.querySelector('#widgets').hidden`), r.slice(0, 3));
    await foto('d2-busca');
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    await esperar(150);
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    await esperar(500);
    check('Esc volta para o fundo', !estado().elevado && !w32.temJanelaAbaixo(hwnd()), w32.temJanelaAbaixo(hwnd()));
    check('foco devolvido à janela anterior', w32.pcBloqueado() || !antes || antes === hwnd() || w32.foreground() === antes, { antes, agora: w32.foreground() });

    // menus
    elevar(); await esperar(300);
    await js(`document.querySelector('#b-nexo').click()`);
    await esperar(150);
    check('menu do Nexo abre', await js(`!document.querySelector('#m-nexo').hidden`));
    await foto('d3-menu');
    await js(`document.body.click()`);
    abaixar(true); await esperar(300);

    // barra de tarefas do Windows: esconde e devolve
    const areaAntes = w32.areaDeTrabalho();
    w32.esconderBarra(screen.getPrimaryDisplay());
    await esperar(400);
    const areaSem = w32.areaDeTrabalho();
    check('esconde a barra do Windows', !w32.barraVisivel() && areaSem.b === d.y + d.height, areaSem);
    w32.mostrarBarra();
    await esperar(400);
    const areaDepois = w32.areaDeTrabalho();
    check('devolve a barra do Windows', w32.barraVisivel() && areaDepois.b === areaAntes.b, { areaAntes, areaDepois });

    await esperar(1000);
    const met = app.getAppMetrics();
    rel.memoria = { totalMB: Math.round(met.reduce((s, m) => s + m.memory.privateBytes, 0) / 1024), processos: met.map(m => ({ tipo: m.type, mb: Math.round(m.memory.privateBytes / 1024) })) };
    log('memória (privada):', rel.memoria);
  } catch (e) {
    check('selftest sem exceções', false, e.stack);
  }
  rel.resumo = `${rel.checks.filter(c => c.ok).length}/${rel.checks.length} ok`;
  fs.writeFileSync(path.join(BASE, 'testes', 'relatorio-desktop.json'), JSON.stringify(rel, null, 2));
  log('RESUMO', rel.resumo);
  setTimeout(() => app.quit(), 300);
};
