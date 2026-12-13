# Encomendas da Padaria

App de celular (abre no navegador e instala como app) para acabar com o papel de encomenda.

- **Celular do balcão:** aba **Novo pedido** → nome do cliente, dia, horário, itens (cada item com sua aba), observações e valores → **Salvar e enviar**.
- **Celular da produção:** aba **Pedidos** → abas **Todos, Salgados, Bolos e Pães, Doces** (e outras que forem criadas em **＋ Nova aba**).
  Cada aba mostra só os itens dela, separados por dia, com os atrasados no topo em vermelho.
  Botões: **Começar** → **Pronto**. Em **Todos**, quando tudo fica pronto: **Entregue ao cliente** e aviso pelo WhatsApp.
- **Aviso no celular** sempre que entra pedido novo (e quando um pedido é alterado ou cancelado).

## Onde fica cada coisa

| O quê | Onde |
|---|---|
| Site (o app) | GitHub Pages do repositório da padaria |
| Banco de dados e login | Supabase da padaria (`supabase/banco.sql`) |
| Envio dos avisos | Edge Function `notificar-pedido` (`supabase/functions/notificar-pedido/index.ts`) |
| Chaves de push | `../CHAVES-PUSH-NAO-PUBLICAR.txt` (fora desta pasta, nunca publicar) |

## Montar do zero (Supabase)

1. **Banco:** SQL Editor → New query → colar `supabase/banco.sql` → Run.
2. **Login:** Authentication → Users → Add user → Create new user (e-mail e senha da padaria, marcar "Auto Confirm").
   Depois, Authentication → Sign In / Providers → desligar "Allow new users to sign up" (ninguém de fora cria conta).
3. **Chaves no site:** Project Settings → API → copiar *Project URL* e a chave *anon/publishable* para `js/config.js`.
4. **Função dos avisos:** Edge Functions → Deploy a new function → Via Editor → nome `notificar-pedido` → colar o `index.ts` → Deploy.
   Edge Functions → Secrets: criar `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT` (valores no arquivo de chaves).
5. **Publicar:** enviar esta pasta para o GitHub e ligar o GitHub Pages (Settings → Pages → branch `main`, pasta `/root`).

## Nos celulares

- Abrir o endereço do GitHub Pages e entrar com o e-mail e a senha da padaria.
- **Android (Chrome):** menu ⋮ → "Instalar app". **iPhone (Safari):** Compartilhar → "Adicionar à Tela de Início"
  (no iPhone o aviso só funciona pelo ícone instalado, iOS 16.4 ou mais novo).
- No celular da produção: Ajustes → **Ligar avisos neste celular** → **Enviar um aviso de teste**.

## Atualizar o app

Mudou algum arquivo? Aumente `VERSAO` em `sw.js` e envie de novo para o GitHub. Os celulares pegam a versão nova sozinhos.

## Testar no computador sem internet

Botão direito em `ferramentas/servidor-local.ps1` → "Executar com o PowerShell" → abrir http://localhost:8765.
Com `SUPABASE_URL` vazio em `js/config.js`, o app roda em **modo de teste** (dados só naquele navegador).
