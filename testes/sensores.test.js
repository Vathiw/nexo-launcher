// Testa helpers/sensores.ps1 isolado: precisa emitir "pronto", gpu e midia; pausar deve silenciar; sair deve encerrar.
const { spawn } = require('child_process');
const path = require('path');
const ps = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
  path.join(__dirname, '..', 'helpers', 'sensores.ps1'), '-Capa', path.join(__dirname, 'capa-teste.jpg')],
  { windowsHide: true });
const eventos = [];
let buf = '';
const t0 = Date.now();
ps.stdout.on('data', d => {
  buf += d.toString('utf8');
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    if (l) { try { eventos.push({ t: Date.now() - t0, ...JSON.parse(l) }); } catch { eventos.push({ t: Date.now() - t0, bruto: l }); } }
  }
});
ps.stderr.on('data', d => process.stderr.write('[stderr] ' + d));
const falhas = [];
setTimeout(() => {
  const ate = eventos.length;
  console.log('eventos ativos:', JSON.stringify(eventos.slice(0, 6)));
  if (!eventos.some(e => e.tipo === 'pronto')) falhas.push('sem evento pronto');
  if (!eventos.some(e => e.tipo === 'gpu' && typeof e.valor === 'number')) falhas.push('sem gpu');
  if (!eventos.some(e => e.tipo === 'midia')) falhas.push('sem midia');
  ps.stdin.write('pausar\n');
  setTimeout(() => {
    const durantePausa = eventos.length - ate;
    console.log('eventos durante pausa (espera 0-1):', durantePausa);
    if (durantePausa > 1) falhas.push('pausa nao silenciou');
    ps.stdin.write('retomar\n');
    setTimeout(() => {
      if (eventos.length - ate - durantePausa < 1) falhas.push('retomar nao voltou a emitir');
      ps.stdin.write('sair\n');
      const limite = setTimeout(() => { falhas.push('sair nao encerrou'); ps.kill(); fim(); }, 3000);
      ps.on('exit', () => { clearTimeout(limite); fim(); });
    }, 1500);
  }, 2500);
}, 6000);
function fim() {
  console.log(falhas.length ? 'FALHOU: ' + falhas.join('; ') : 'OK sensores');
  process.exit(falhas.length ? 1 : 0);
}
