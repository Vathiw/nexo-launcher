// Testes da busca com a lista real de apps do PC (testes/apps-teste.json, gerada pelo helpers/apps.ps1)
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const B = require('../ui/busca.js');

const arq = path.join(__dirname, 'apps-teste.json');
const apps = fs.existsSync(arq) ? JSON.parse(fs.readFileSync(arq, 'utf8').replace(/^﻿/, '')) : [];
let ok = 0, falhas = 0;
function t(nome, fn) {
  try { fn(); ok++; console.log('  ok  ' + nome); }
  catch (e) { falhas++; console.log('  X   ' + nome + ' -> ' + e.message); }
}
const primeiro = q => B.buscar(q, apps)[0];

console.log(`apps carregados: ${apps.length}`);
t('lista de apps não vazia', () => assert(apps.length > 50));
t('"brave" -> Brave primeiro', () => assert.strictEqual(primeiro('brave').nome, 'Brave'));
t('"disc" -> Discord primeiro', () => assert.strictEqual(primeiro('disc').nome, 'Discord'));
t('"vsc" -> Visual Studio Code (subsequência/iniciais)', () => assert.strictEqual(primeiro('vsc').nome, 'Visual Studio Code'));
t('"bra" não traz lixo (Sobre o Java, Booster Pack)', () => { const n = B.buscar('bra', apps).map(r => r.nome); assert(!n.includes('Sobre o Java') && !n.includes('Booster Pack Heroes'), n.join(', ')); });
t('"visstu" -> Visual Studio Code (começos de palavras)', () => assert(B.buscar('visstu', apps).some(r => r.nome === 'Visual Studio Code')));
t('"bloco" -> Bloco de notas', () => assert.strictEqual(primeiro('bloco').nome, 'Bloco de notas'));
t('sem acento: "configuracoes" acha Configurações', () => assert(/Configura/.test(primeiro('configuracoes').nome)));
t('"lol" acha League of Legends pelas iniciais', () => assert(B.buscar('lol', apps).some(r => r.nome === 'League of Legends')));
t('comando "gerenciador"', () => assert.strictEqual(primeiro('gerenciador').nome, 'Gerenciador de Tarefas'));
t('comando por apelido "lock"', () => assert(B.buscar('lock', apps).some(r => r.nome === 'Bloquear PC')));
t('calc 12*(3+4) = 84', () => assert.strictEqual(B.calcular('12*(3+4)'), 84));
t('calc com vírgula 2,5+1 = 3.5', () => assert.strictEqual(B.calcular('2,5+1'), 3.5));
t('calc 10% de 200 via 200*10%', () => assert.strictEqual(B.calcular('200*10%'), 20));
t('calc 2^10 = 1024', () => assert.strictEqual(B.calcular('2^10'), 1024));
t('calc 3x4 = 12', () => assert.strictEqual(B.calcular('3x4'), 12));
t('"123" sozinho não é conta', () => assert.strictEqual(B.calcular('123'), null));
t('"=123" é conta', () => assert.strictEqual(B.calcular('=123'), 123));
t('calc rejeita código', () => assert.strictEqual(B.calcular('alert(1)'), null));
t('calc rejeita divisão por zero', () => assert.strictEqual(B.calcular('1/0'), null));
t('precedência 2+3*4 = 14', () => assert.strictEqual(B.calcular('2+3*4'), 14));
t('menos unário -(2+3)*2 = -10', () => assert.strictEqual(B.calcular('-(2+3)*2'), -10));
t('potência à direita 2^3^2 = 512', () => assert.strictEqual(B.calcular('2^3^2'), 512));
t('decimal 0.1+0.2 = 0.3', () => assert.strictEqual(B.calcular('0.1+0.2'), 0.3));
t('parêntese aberto não quebra', () => assert.strictEqual(B.calcular('(2+3'), null));
t('resultado de conta vem primeiro', () => assert.strictEqual(primeiro('7*6').tipo, 'calc'));
t('URL "github.com" vira link', () => assert.strictEqual(primeiro('github.com').alvo.valor, 'https://github.com'));
t('"g clima lavras" vira busca Google', () => { const r = primeiro('g clima lavras'); assert.strictEqual(r.tipo, 'web'); assert(r.alvo.valor.includes('google.com/search?q=clima%20lavras')); });
t('"yt lofi" vira busca YouTube', () => assert(primeiro('yt lofi').alvo.valor.includes('youtube.com/results')));
t('última opção é sempre pesquisar na web', () => { const r = B.buscar('xyzqwe', apps); assert.strictEqual(r[r.length - 1].tipo, 'web'); });
t('uso frequente sobe o app', () => {
  const sem = B.buscar('d', apps).map(r => r.nome);
  const disc = apps.find(a => a.nome === 'Discord');
  const com = B.buscar('d', apps, { [disc.id]: 10 }).map(r => r.nome);
  assert(com.indexOf('Discord') <= sem.indexOf('Discord') || sem.indexOf('Discord') === -1);
  assert(com.indexOf('Discord') >= 0 && com.indexOf('Discord') < 3);
});
t('consulta vazia não retorna nada', () => assert.strictEqual(B.buscar('   ', apps).length, 0));

console.log(`\n${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
