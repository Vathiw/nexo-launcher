// Autoteste do modo área de trabalho: `npx electron . --selftest` com "modo": "desktop".
const fs = require('fs');
const path = require('path');
const { screen } = require('electron');

module.exports = async function selftest(ctx) {
  const { app, win, BASE, indexarApps, log, estado, elevar, abaixar, w32, hwnd, atalho, globalShortcut, secundarias, abrir, alternar, busca2, hwndBusca2, monitorDaBusca, liberarBusca2, iniciarTeclaWin, pararTeclaWin, abrirDock, fecharDocks, docks, dockDoNexoCoberto, pausarVigiaMouse } = ctx;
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
    // o que aparece DE FATO na tela (sem moldura/borda invisível do Windows), em pixels físicos
    const igual = (v, r) => !!v && v.x === r.x && v.y === r.y && v.width === r.width && v.height === r.height;
    const vis = w32.areaVisivel(hwnd()), fis = screen.dipToScreenRect(null, d);
    check('tela cheia de verdade (sem bordas nem deslocamento)', igual(vis, fis), { vis, fis });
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
      const v2 = w32.areaVisivel(s2.hwnd), f2 = screen.dipToScreenRect(null, dx.bounds);
      check(`monitor extra ${dx.bounds.x},${dx.bounds.y}: tela cheia de verdade`, igual(v2, f2), { v2, f2 });
      s2.win.moveTop(); await esperar(200);
      check(`monitor extra ${dx.bounds.x},${dx.bounds.y}: continua no fundo`, !w32.temJanelaAbaixo(s2.hwnd), w32.temJanelaAbaixo(s2.hwnd));
      await esperar(600);
      const t2 = await s2.win.webContents.executeJavaScript(`({ hora: document.querySelector('#hora').textContent, fundo: getComputedStyle(document.querySelector('#fundo')).backgroundImage.slice(0, 30), dock: document.querySelectorAll('#abertas button').length, vazio: !document.querySelector('#sem-janelas').hidden })`, true);
      const reaisAqui = w32.janelasDaBarra().filter(j => j.monitor && j.monitor.x === dx.bounds.x && j.monitor.y === dx.bounds.y).length;
      check(`monitor extra ${dx.bounds.x},${dx.bounds.y}: relógio, fundo e janelas dele`, /^\d\d:\d\d$/.test(t2.hora) && /url\(/.test(t2.fundo) && t2.dock === reaisAqui, { ...t2, reaisAqui });
      const img = await s2.win.webContents.capturePage();
      fs.writeFileSync(path.join(SHOTS, `d0-monitor-${dx.bounds.x}.png`), img.toPNG());
    }

    {
      const antes = JSON.stringify(JSON.parse(fs.readFileSync(path.join(BASE, 'config.json'), 'utf8')).fixados);
      await js(`document.querySelector('#dock').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))`);
      await esperar(400);
      const ed = await js(`({ cls: document.body.classList.contains('editando-dock'), xs: [...document.querySelectorAll('#fixos .x')].filter(x => getComputedStyle(x).display !== 'none').length, n: document.querySelectorAll('#fixos button').length, acoes: getComputedStyle(document.querySelector('#editar-acoes')).display })`);
      check('dock: clique direito entra no modo edição (× em cada app)', ed.cls && ed.xs === ed.n && ed.n > 0 && ed.acoes === 'flex', ed);
      await foto('d0-editar-dock');
      // arrasta o 1º para depois do 2º e confere a ordem salva; depois devolve a ordem original
      const ordem = await js(`(async () => {
        const bs = [...document.querySelectorAll('#fixos button')];
        const dt = new DataTransfer();
        bs[0].dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
        const r = bs[1].getBoundingClientRect();
        const op = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.right - 2, clientY: r.top + 5 };
        bs[1].dispatchEvent(new DragEvent('dragover', op));
        bs[1].dispatchEvent(new DragEvent('drop', op));
        bs[0].dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
        await new Promise(r => setTimeout(r, 300));
        return [...document.querySelectorAll('#fixos button')].map(b => b.dataset.nome);
      })()`);
      const salvo = JSON.parse(fs.readFileSync(path.join(BASE, 'config.json'), 'utf8')).fixados;
      const orig = JSON.parse(antes);
      check('dock: arrastar reordena e salva', ordem[0] === orig[1] && ordem[1] === orig[0] && salvo[0] === orig[1], { ordem: ordem.slice(0, 3), salvo: salvo.slice(0, 3) });
      await js(`window.nexo.salvarFixados(${antes}).then(() => 0)`);
      await js(`document.querySelector('#b-dock-pronto').click()`);
      await esperar(300);
      const depois = JSON.stringify(JSON.parse(fs.readFileSync(path.join(BASE, 'config.json'), 'utf8')).fixados);
      const saiu = await js(`!document.body.classList.contains('editando-dock')`);
      check('dock: "Pronto" sai da edição (ordem original de volta)', saiu && depois === antes, { saiu });
      // bug de 06/12: o "Pronto" escondia a tela principal (0 x 32761 px) — o gancho de z-order gravava lixo
      await esperar(500);
      const ej = w32.estadoJanela(hwnd()), m = screen.dipToScreenRect(null, screen.getPrimaryDisplay().bounds);
      check('dock: depois do "Pronto" a tela continua visível e inteira', ej.vis && ej.r && ej.r.r - ej.r.x === m.width && ej.r.b - ej.r.y === m.height, ej);
    }

    {
      // abre um app da Store pelo caminho de verdade (shell:AppsFolder via ShellExecute) e fecha
      const { execSync } = require('child_process');
      const calc = () => { try { return /CalculatorApp/i.test(execSync('tasklist /fi "imagename eq CalculatorApp.exe" /nh', { encoding: 'utf8' })); } catch { return false; } };
      const jaAberta = calc();
      abrir({ tipo: 'app', valor: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App' });
      let abriu = false;
      for (let i = 0; i < 24 && !abriu; i++) { await esperar(250); abriu = calc(); }
      check('abre app pelo Menu Iniciar (Calculadora)', abriu, { jaAberta });
      if (abriu && !jaAberta) {
        try { execSync('taskkill /im CalculatorApp.exe /f', { stdio: 'ignore' }); } catch {}
        // espera a janela sumir de vez para não atrapalhar a conferência do dock
        for (let i = 0; i < 20 && w32.janelasDaBarra().some(j => /Calculadora|Calculator/i.test(j.titulo)); i++) await esperar(250);
      }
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
    // a janela do Brave já aberta pode vir antes do app (de propósito: Enter vai direto para ela)
    check('busca funciona e widgets continuam', (r[0] === 'Brave' || (r[1] === 'Brave' && /brave/i.test(r[0]))) && await js(`!document.querySelector('#widgets').hidden`), r.slice(0, 3));
    await foto('d2-busca');
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    await esperar(150);
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    await esperar(500);
    check('Esc volta para o fundo', !estado().elevado && !w32.temJanelaAbaixo(hwnd()), w32.temJanelaAbaixo(hwnd()));
    check('foco devolvido à janela anterior', w32.pcBloqueado() || !antes || antes === hwnd() || w32.foreground() === antes, { antes, agora: w32.foreground() });

    // Ctrl+Space com 2+ monitores: busca abre no monitor extra
    const dBusca = monitorDaBusca();
    if (dBusca) {
      await alternar();
      await esperar(700);
      const b2 = busca2(), r = b2.getBounds(), wa = dBusca.workArea;
      const dentro = r.x >= wa.x && r.x + r.width <= wa.x + wa.width && r.y >= wa.y && r.y + r.height <= wa.y + wa.height;
      const fg = w32.foreground();
      check('Ctrl+Space (2 monitores): busca abre no monitor extra', b2.isVisible() && dentro && (w32.pcBloqueado() || fg === hwndBusca2()), { r, wa, fg, meu: hwndBusca2() });
      const t = await b2.webContents.executeJavaScript(`(async () => {
        const q = document.querySelector('#q'); q.value = 'bloco'; q.dispatchEvent(new Event('input'));
        await new Promise(r => setTimeout(r, 200));
        return { foco: document.activeElement === q, itens: document.querySelectorAll('#lista li').length, acoes: document.querySelector('#acoes').hidden };
      })()`, true);
      check('busca do monitor extra: digita e acha apps', t.itens > 0 && t.acoes, t);
      const img = await b2.webContents.capturePage();
      fs.writeFileSync(path.join(SHOTS, 'd0-busca-monitor-extra.png'), img.toPNG());
      await alternar();
      await esperar(300);
      check('Ctrl+Space de novo fecha a busca do monitor extra', !b2.isVisible());

      // sem uso por 5 min ela é fechada (aqui chamamos direto) e reabre normalmente depois
      liberarBusca2();
      check('busca do monitor extra: fecha quando fica sem uso', busca2() === null);
    }

    // tecla Win sozinha (aqui com F24, para não abrir o Menu Iniciar de verdade)
    {
      const koffi = require(path.join(BASE, 'node_modules', 'koffi'));
      const SendInput = koffi.load('user32.dll').func('uint32_t __stdcall SendInput(uint32_t n, void *inputs, int size)');
      const tecla = (vk, up) => { const b = Buffer.alloc(40); b.writeUInt32LE(1, 0); b.writeUInt16LE(vk, 8); b.writeUInt32LE(up ? 2 : 0, 12); SendInput(1, b, 40); };
      iniciarTeclaWin(['--aceitar-injetadas', '--tecla-teste=135']);
      await esperar(1500);
      tecla(0x87); await esperar(50); tecla(0x87, true);
      await esperar(1200);
      const aberta = dBusca ? !!busca2() && busca2().isVisible() : estado().elevado;
      check('tecla Win sozinha abre o Nexo', aberta, { doisMonitores: !!dBusca });
      tecla(0x87); tecla(0x86); tecla(0x86, true); tecla(0x87, true); // "Win" + outra tecla: não conta
      await esperar(800);
      const continua = dBusca ? !!busca2() && busca2().isVisible() : estado().elevado;
      check('Win + outra tecla não mexe no Nexo', continua === aberta);
      pararTeclaWin();
      if (dBusca) { if (busca2() && busca2().isVisible()) await alternar(); } else abaixar(false);
      await esperar(300);
    }

    // busca: janelas abertas, comandos de volume/telas, saídas de áudio, pastas recentes
    {
      elevar(); await esperar(2500); // elevar também lista as saídas de áudio
      const palavra = j => ((j.titulo.match(/[A-Za-zÀ-ú]{4,}/) || [''])[0]).toLowerCase();
      const reais = w32.janelasDaBarra().filter(j => palavra(j));
      if (reais.length) {
        const nomeApp = palavra(reais[0]);
        await digitar(nomeApp);
        const r = await js(`[...document.querySelectorAll('#lista li')].map(li => li.className + ' | ' + li.querySelector('.nome').textContent)`);
        check('busca mostra a janela aberta', r.some(x => /janela/.test(x)), { busca: nomeApp, r: r.slice(0, 4) });
      }
      await digitar('volume');
      const vol = await js(`[...document.querySelectorAll('#lista .nome')].map(n => n.textContent)`);
      check('busca: comandos de volume', vol.includes('Aumentar volume') && vol.includes('Diminuir volume'), vol);
      await digitar('saida de audio');
      const au = await js(`[...document.querySelectorAll('#lista .nome')].map(n => n.textContent)`);
      check('busca: saídas de áudio', au.some(n => n.startsWith('Saída de áudio:')), au.slice(0, 4));
      await digitar('pastas recentes');
      const rec = await js(`[...document.querySelectorAll('#lista li.link .sub')].map(n => n.textContent)`);
      check('busca: pastas recentes', rec.some(t => /^(Pasta recente|Acesso rápido)/.test(t)), rec.slice(0, 3));
      await digitar('');
      abaixar(false); await esperar(300);
    }

    // dock flutuante: sobe no pé do monitor, com os apps fixados, e desce
    {
      const dDock = screen.getAllDisplays().find(x => x.id !== screen.getPrimaryDisplay().id) || screen.getPrimaryDisplay();
      pausarVigiaMouse(true);
      abrirDock(dDock);
      await esperar(1500);
      const k = docks.get(dDock.id);
      const r = k && k.win.getBounds(), b = dDock.bounds;
      const info = k && await k.win.webContents.executeJavaScript(`({ aberto: document.body.classList.contains('dock-aberto'), fixos: document.querySelectorAll('#fixos button').length, busca: getComputedStyle(document.querySelector('#busca')).display })`, true);
      check('dock flutuante: aparece no pé do monitor, centralizado', !!k && k.win.isVisible() && r.y + r.height === b.y + b.height && Math.abs((r.x + r.width / 2) - (b.x + b.width / 2)) <= 1 && info.aberto && info.fixos > 0 && info.busca === 'none', { r, b, info });
      if (k) { const img = await Promise.race([k.win.webContents.capturePage(), esperar(3000).then(() => { throw new Error('capturePage do dock não respondeu'); })]); fs.writeFileSync(path.join(SHOTS, 'd0-dock-flutuante.png'), img.toPNG()); }
      fecharDocks();
      await esperar(500);
      check('dock flutuante: some ao sair', !!k && !k.win.isVisible());
      pausarVigiaMouse(false);

      // gatilho de verdade: cursor na borda de baixo abre; cursor longe fecha
      const koffi = require(path.join(BASE, 'node_modules', 'koffi'));
      const SetCursorPos = koffi.load('user32.dll').func('bool __stdcall SetCursorPos(int x, int y)');
      const antesMouse = screen.getCursorScreenPoint();
      const fis = screen.dipToScreenPoint({ x: dDock.bounds.x + Math.round(dDock.bounds.width / 2), y: dDock.bounds.y + dDock.bounds.height - 1 });
      if (!dockDoNexoCoberto(dDock)) log('AVISO dock do Nexo visível nesse monitor: o flutuante não precisa aparecer; pulando o gatilho do mouse');
      else {
        SetCursorPos(fis.x, fis.y);
        await esperar(900);
        const k2 = docks.get(dDock.id);
        check('dock flutuante: mouse na borda de baixo abre', !!k2 && k2.aberto && k2.win.isVisible());
        const longe = screen.dipToScreenPoint({ x: dDock.bounds.x + 200, y: dDock.bounds.y + 200 });
        SetCursorPos(longe.x, longe.y);
        await esperar(1200);
        check('dock flutuante: mouse longe fecha', !!k2 && !k2.aberto && !k2.win.isVisible());
      }
      const volta = screen.dipToScreenPoint(antesMouse);
      SetCursorPos(volta.x, volta.y);
    }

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
