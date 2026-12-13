-- ATENDENTE DO WHATSAPP — tabelas extras (rode depois do banco.sql). Pode rodar de novo sem problema.

-- De onde veio o pedido: 'balcao' (app) ou 'whatsapp' (atendente)
alter table public.pedidos add column if not exists origem text not null default 'balcao';

-- Configuração do atendente (uma linha só): ligado/desligado e tudo o que ele precisa saber
create table if not exists public.atendente_config (
  id int primary key default 1 check (id = 1),
  ligado boolean not null default false,
  informacoes text not null default '',
  horas_pausa int not null default 4,
  updated_at timestamptz not null default now()
);
insert into public.atendente_config (id) values (1) on conflict (id) do nothing;

-- Uma linha por cliente que conversou no WhatsApp
create table if not exists public.wa_conversas (
  telefone text primary key,
  nome text,
  pausado_ate timestamptz,
  motivo_pausa text,
  atualizado timestamptz not null default now()
);

-- Histórico das conversas (só texto; áudio entra já transcrito)
create table if not exists public.wa_mensagens (
  id bigint generated always as identity primary key,
  telefone text not null,
  papel text not null check (papel in ('cliente', 'atendente', 'equipe')),
  texto text not null,
  wa_id text unique,
  created_at timestamptz not null default now()
);
create index if not exists wa_mensagens_tel_idx on public.wa_mensagens (telefone, created_at);

alter table public.atendente_config enable row level security;
alter table public.wa_conversas enable row level security;
alter table public.wa_mensagens enable row level security;
drop policy if exists "equipe" on public.atendente_config;
drop policy if exists "equipe" on public.wa_conversas;
drop policy if exists "equipe" on public.wa_mensagens;
create policy "equipe" on public.atendente_config for all to authenticated using (true) with check (true);
create policy "equipe" on public.wa_conversas for all to authenticated using (true) with check (true);
create policy "equipe" on public.wa_mensagens for select to authenticated using (true);
grant select, insert, update, delete on public.atendente_config, public.wa_conversas to authenticated;
grant select on public.wa_mensagens to authenticated;
revoke all on public.atendente_config, public.wa_conversas, public.wa_mensagens from anon;
