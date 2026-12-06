// Autoteste: `npx electron . --selftest`. Gera testes/shots/*.png e testes/relatorio.json e fecha.
const fs = require('fs');
const path = require('path');

module.exports = async function selftest(ctx) {
  const { app, win, BASE, indexarApps, mostrar, esconder, globalShortcut, atalho, log, estado } = ctx;
  const SHOTS = path.join(BASE, 'testes', 'shots');
  fs.mkdirSync(SHOTS, { recursive: true });
  const esperar = ms => new Promise(r => setTimeout(r, ms));
  const js = code => win.webContents.executeJavaScript(code, true);
  const rel = { inicio: new Date().toISOString(), checks: [], shots: [] };
  const check = (nome, ok, info) => { rel.checks.push({ nome, ok: !!ok, info }); log(`${ok ? 'OK ' : 'FALHA'} ${nome}${info !== undefined ? ' — ' + JSON.stringify(info) : ''}`); };
  async function foto(nome) {
    await esperar(350);
    const img = await win.webContents.capturePage();
    const arq = path.join(SHOTS, nome + '.png');
    fs.writeFileSync(arq, img.toPNG());
    const { width, height } = img.getSize();
    rel.shots.push({ nome, width, height, bytes: fs.statSync(arq).size });
  }
  async function digitar(texto) {
    await js(`(() => { const q = document.querySelector('#q'); q.value = ${JSON.stringify(texto)}; q.dispatchEvent(new Event('input')); })()`);
    await esperar(120);
  }
  const lerResultados = () => js(`[...document.querySelectorAll('#lista li')].map(li => ({ nome: li.querySelector('.nome').textContent, sel: li.classList.contains('sel'), img: !!li.querySelector('img'), imgOk: (() => { const i = li.querySelector('img'); return i ? i.naturalWidth > 0 : null; })() }))`);

  try {
    await new Promise(r => win.webContents.once('did-finish-load', r));
    check('atalho global registrado', atalho && globalShortcut.isRegistered(atalho), atalho);

    if (!estado().apps.length) await indexarApps();
    check('apps indexados', estado().apps.length > 50, estado().apps.length);

    mostrar(true);
    // espera clima + sensores chegarem (até 8 s)
    for (let i = 0; i < 32; i++) { const e = estado(); if (e.clima && e.ultimaMidia && e.ultimaGpu !== null) break; await esperar(250); }
    await esperar(2200); // CPU precisa de 2 amostras; GPU de 1 ciclo
    const e = estado();
    check('clima recebido', !!e.clima, e.clima);
    check('mídia recebida', !!e.ultimaMidia, e.ultimaMidia);
    check('GPU recebida', typeof e.ultimaGpu === 'number', e.ultimaGpu);

    const tela = await js(`({
      hora: document.querySelector('#hora').textContent,
      semana: document.querySelector('#dia-semana').textContent,
      cpu: document.querySelector('.medidor[data-k=cpu] .valor').textContent,
      ram: document.querySelector('.medidor[data-k=ram] .valor').textContent,
      gpu: document.querySelector('.medidor[data-k=gpu] .valor').textContent,
      disco: document.querySelector('.medidor[data-k=disco] .valor').textContent,
      temp: document.querySelector('#c-temp').textContent,
      dock: [...document.querySelectorAll('#dock button')].map(b => ({ nome: b.dataset.nome, imgOk: b.querySelector('img') ? b.querySelector('img').naturalWidth > 0 : false })),
      foco: document.activeElement && document.activeElement.id,
      visivel: document.body.classList.contains('visivel'),
    })`);
    check('relógio preenchido', /^\d\d:\d\d$/.test(tela.hora), tela.hora);
    check('medidores preenchidos', [tela.cpu, tela.ram, tela.gpu, tela.disco].every(v => /%$/.test(v)), [tela.cpu, tela.ram, tela.gpu, tela.disco]);
    check('clima na tela', /\d°/.test(tela.temp), tela.temp);
    check('dock com ícones', tela.dock.length >= 3 && tela.dock.every(d => d.imgOk), tela.dock);
    check('busca focada ao abrir', tela.foco === 'q', tela.foco);
    check('animação de entrada aplicada', tela.visivel);
    await foto('1-widgets');

    await digitar('bra');
    let r = await lerResultados();
    check('"bra" -> Brave primeiro com ícone', r[0] && r[0].nome === 'Brave' && r[0].imgOk, r.slice(0, 3));
    await foto('2-busca-app');

    // teclado de verdade (eventos de input do Chromium)
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Down' });
    await esperar(150);
    r = await lerResultados();
    check('seta para baixo move a seleção', r[1] && r[1].sel, r.map(x => x.sel));

    await digitar('12*(3+4)');
    r = await lerResultados();
    check('calculadora mostra 84', r[0] && r[0].nome === '84', r[0]);
    await foto('3-calculadora');

    await digitar('config');
    r = await lerResultados();
    check('"config" lista Configurações e comandos', r.some(x => /Configura/.test(x.nome)), r.map(x => x.nome));
    await foto('4-busca-comandos');

    await digitar('yt lofi');
    r = await lerResultados();
    check('"yt lofi" vira busca no YouTube', r[0] && r[0].nome === 'lofi', r[0]);

    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    await esperar(200);
    const vazio = await js(`document.querySelector('#q').value === '' && !document.querySelector('#widgets').hidden`);
    check('Esc limpa a busca e volta aos widgets', vazio);

    // esconder e mostrar de novo (ciclo do atalho)
    esconder();
    await esperar(300);
    check('janela esconde', !win.isVisible());
    const t0 = Date.now();
    mostrar(true);
    await esperar(50);
    check('janela reabre', win.isVisible(), `${Date.now() - t0}ms`);

    // abrir apps de verdade: um com caminho de exe e um da Store; fecha depois (só se não estavam abertos antes)
    const { execSync } = require('child_process');
    const rodando = img => execSync(`tasklist /FI "IMAGENAME eq ${img}" /NH`, { encoding: 'utf8' }).toLowerCase().includes(img.toLowerCase());
    for (const [nome, img] of [['Mapa de Caracteres', 'charmap.exe'], ['Calculadora', 'CalculatorApp.exe']]) {
      const a = estado().apps.find(x => x.nome === nome);
      if (!a) { check(`abrir ${nome}`, false, 'app não encontrado'); continue; }
      if (rodando(img)) { check(`abrir ${nome}`, true, 'já estava aberto, pulei'); continue; }
      ctx.abrir({ tipo: 'app', valor: a.id });
      let ok = false;
      for (let i = 0; i < 20 && !ok; i++) { await esperar(300); ok = rodando(img); }
      check(`abrir ${nome} (${a.id})`, ok);
      if (ok) { try { execSync(`taskkill /IM ${img} /F`, { stdio: 'ignore' }); } catch {} }
    }

    // memória
    await esperar(1000);
    const met = app.getAppMetrics();
    const kb = met.reduce((s, m) => s + m.memory.workingSetSize, 0);
    rel.memoria = { totalMB: Math.round(kb / 1024), processos: met.map(m => ({ tipo: m.type, mb: Math.round(m.memory.workingSetSize / 1024), pid: m.pid })) };
    log('memória electron:', rel.memoria);
  } catch (e) {
    check('selftest sem exceções', false, e.stack);
  }
  rel.fim = new Date().toISOString();
  rel.resumo = `${rel.checks.filter(c => c.ok).length}/${rel.checks.length} ok`;
  fs.writeFileSync(path.join(BASE, 'testes', 'relatorio.json'), JSON.stringify(rel, null, 2));
  log('RESUMO', rel.resumo);
  setTimeout(() => app.quit(), 300);
};
