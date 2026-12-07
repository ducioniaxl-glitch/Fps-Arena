# Arena FPS (teste)

FPS 3D de arena fechada (Three.js) com bots que usam A*, visão, audição e rajadas.
Humanos entram na mesma sala, são balanceados entre os times AZUL e VERMELHO, e os bots
saem para abrir as vagas (4 por time).

## Rodar
1. Rode `supabase.sql` no SQL Editor do Supabase.
2. Em **Authentication → Sign In / Providers**: Email ligado com **Confirm email DESLIGADO**,
   e **Allow anonymous sign-ins** ligado.
3. Edite `config.js` com a Project URL e a anon key (Project Settings → API).
4. Suba tudo num repositório e ative **Settings → Pages → Deploy from branch → main / (root)**.

Dá para testar sem Supabase com o botão "Jogar offline" (só bots).

## Plano grátis
- Sozinho na sala: nenhuma mensagem de jogo é enviada.
- Com outros humanos: `NET_HZ` pacotes/s por jogador. O host manda bots + placar em 1 pacote.
- Máx. 6 humanos por sala (`MAX_HUMANS`); salas extras abrem sozinhas.
- Pausou por mais de 90 s: o jogo sai da sala e o consumo volta a zero.
- Banco: 1 escrita leve por minuto por jogador, só se houve kill ou morte.
