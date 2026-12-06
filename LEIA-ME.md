# Nexo

Launcher com widgets para Windows. **Ctrl+Space** mostra/esconde.

## O que tem
- Relógio e data
- Sistema: CPU, RAM, GPU (motor 3D) e disco C:
- Tocando agora: Spotify, YouTube no navegador etc. (controles de mídia do Windows), com anterior/play/próxima
- Clima (Open-Meteo, sem chave): cidade em `config.json`
- Nota rápida (salva em `dados/nota.txt`)
- Dock com apps fixados

## Busca
| Digite | Faz |
|---|---|
| nome do app (`disc`, `vsc`, `lol`) | abre o app (todos do Menu Iniciar, inclusive da Store) |
| conta (`12*(3+4)`, `2,5+1`, `200*10%`, `2^10`) | Enter copia o resultado |
| `g algo` / `yt algo` | pesquisa no Google / YouTube |
| `github.com` ou `C:\pasta` | abre o site / a pasta |
| qualquer outra coisa | última opção: pesquisar na web |

Comandos: Configurações, Gerenciador de Tarefas, Bloquear PC, Downloads, Documentos, Lixeira,
Alternar ícones da área de trabalho, Recarregar lista de apps, Abrir configuração do Nexo, Sair do Nexo.

Teclas: ↑/↓ navegar · Enter abrir · **Ctrl+Enter** (ou clique direito) fixa/desfixa no dock · Esc limpa/fecha.
Digitar em qualquer lugar vai direto para a busca.

## Atalhos e extras (v0.4)
- **Tecla Win sozinha** abre o Nexo (igual ao Ctrl+Space). Win+E, Win+Shift+S, Win+D etc. continuam normais.
  Com jogo/vídeo em tela cheia em foco, a Win funciona como sempre. Desligar: `"teclaWin": false`.
- **Dois monitores**: Ctrl+Space / Win abrem a busca no monitor extra (`buscaMonitor`). Ela fecha sozinha
  depois de 5 min sem uso (libera memória).
- **Dock flutuante**: encoste o mouse na borda de baixo de qualquer monitor e o dock sobe por cima das janelas;
  some quando o mouse sai. Desligar: `"dockFlutuante": false`.
- **Modo jogo**: com jogo/vídeo em tela cheia em foco, o Nexo solta o Ctrl+Space (no Valorant é agachar+pular)
  e não aparece por cima. Volta sozinho quando você sai da tela cheia.
- **Busca**: janelas abertas (vai direto para ela) · `volume` (aumentar/diminuir/mudo) · `saída de áudio`
  (troca fone/caixa) · `só a tela principal` / `estender telas` · `pastas recentes` (ou o nome da pasta).
- **Stream Deck no celular**: botão "Buscar no PC" (abre a busca; usa `electron.exe <pasta> --buscar`).
- **Modo shell**: se o Nexo congelar (sem sinal de vida por 45 s), o supervisor fecha e reabre.

## Editar o dock (barra de baixo)
**Clique direito no dock** (ou ⚙ > Editar dock):
- **×** tira o app · **arrastar** muda a ordem · **+** numa janela aberta fixa aquele app
- **+ Adicionar app**: digite o nome e dê Enter (ou clique) para fixar/tirar
- **Pronto** ou **Esc** termina. Fica salvo em `fixados` no `config.json`.

## Configuração (`config.json`)
- `atalho`: padrão `Control+Space`. **Atenção:** rouba o Ctrl+Space do VS Code/IntelliJ (sugestões).
  Se incomodar, troque para `Alt+Space` ou `Control+Alt+Space`. Se o atalho estiver ocupado, o Nexo usa `Control+Alt+Space`.
- `cor`: cor de destaque
- `cidade`: `{ nome, lat, lon }` do clima
- `fixados`: nomes dos apps do dock
- `esconderAoPerderFoco`, `aceleracaoGpu` (desligada = menos memória)
- `buscaMonitor` (modo área de trabalho com 2+ monitores): onde o Ctrl+Space abre a busca —
  `secundario` (padrão: no monitor extra), `mouse` (no monitor onde está o mouse) ou `principal` (traz a tela principal)

Mudou o config? Clique direito no ícone da bandeja > Sair e abra de novo.

## Iniciar
- `Iniciar Nexo.cmd`
- Início automático: ícone na bandeja > **Iniciar com o Windows**

## Leveza
- Escondido: ~125 MB (memória privada), 0% CPU. Sensores só rodam com a janela aberta;
  o helper de mídia/GPU (PowerShell) é encerrado após 5 min escondido.
- Lista de apps reindexa a cada 6 h (ícones em cache em `dados/icones`).

## Testes
- `npm test`: busca/calculadora com a lista real de apps
- `node testes/sensores.test.js`: helper de mídia/GPU
- `npx electron . --selftest` (com o Nexo fechado): abre a janela, testa widgets, busca, teclado,
  abre e fecha Mapa de Caracteres e Calculadora, mede memória; gera `testes/shots/*.png` e `testes/relatorio.json`

## Modo área de trabalho e modo shell (v0.2)
- **Área de trabalho** (padrão): o Nexo fica no lugar do papel de parede, atrás das janelas, e esconde a barra do Windows.
  Abre sozinho no login pela tarefa agendada **Nexo Launcher** (Agendador de Tarefas; o Nexo cria/confere sozinho,
  sem precisar de administrador). Ela abre logo no login; a chave Run do Windows atrasava ~25 s. Desligar: bandeja >
  "Iniciar com o Windows" (`iniciarComWindows` no config.json). No modo shell a tarefa não abre um 2º Nexo. Cada monitor extra ganha relógio + as janelas abertas nele.
- **Shell**: o Nexo substitui o Explorer (sem barra, Iniciar e bandeja do Windows). Para testar: `Testar modo shell.cmd`
  (sai da conta). Um supervisor reabre o Nexo se ele cair; 3 quedas em 2 min = volta ao Windows sozinho.
- **Saídas de emergência**: `Ctrl+Alt+Shift+W` · menu ⚙ > Voltar ao Windows ·
  Ctrl+Alt+Del > Gerenciador de Tarefas > Executar nova tarefa > `Voltar ao Windows (emergencia).cmd`.
- Autotestes: `npx electron . --selftest` (usa o `modo` do config.json).
