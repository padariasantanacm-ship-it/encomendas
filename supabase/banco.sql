-- ENCOMENDAS DA PADARIA — banco de dados
-- Rode este arquivo inteiro no Supabase: SQL Editor → New query → colar → Run.
-- Pode rodar de novo sem problema (não apaga nada).

-- Abas (Salgados, Bolos e Pães, Doces e as que a padaria criar)
create table if not exists public.categorias (
  id bigint generated always as identity primary key,
  nome text not null,
  emoji text not null default '📦',
  ordem int not null default 0,
  ativa boolean not null default true,
  created_at timestamptz not null default now()
);

-- Pedidos de encomenda
create table if not exists public.pedidos (
  id bigint generated always as identity primary key,
  cliente text not null,
  telefone text,
  entrega_data date not null,
  entrega_hora time,
  tipo_entrega text not null default 'retirada' check (tipo_entrega in ('retirada', 'entrega')),
  endereco text,
  observacoes text,
  valor_total numeric(10,2),
  valor_pago numeric(10,2) not null default 0,
  status text not null default 'aberto' check (status in ('aberto', 'entregue', 'cancelado')),
  criado_por text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists pedidos_entrega_idx on public.pedidos (entrega_data);

-- Itens de cada pedido (cada item cai na aba da sua categoria)
create table if not exists public.itens_pedido (
  id bigint generated always as identity primary key,
  pedido_id bigint not null references public.pedidos(id) on delete cascade,
  categoria_id bigint references public.categorias(id),
  descricao text not null,
  quantidade text,
  status text not null default 'novo' check (status in ('novo', 'fazendo', 'pronto')),
  created_at timestamptz not null default now()
);
create index if not exists itens_pedido_pedido_idx on public.itens_pedido (pedido_id);

-- Celulares que recebem o aviso de pedido novo
create table if not exists public.push_aparelhos (
  id bigint generated always as identity primary key,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  aparelho text,
  created_at timestamptz not null default now()
);

-- Abas iniciais (só se ainda não existir nenhuma)
insert into public.categorias (nome, emoji, ordem)
select * from (values ('Salgados', '🥟', 0), ('Bolos e Pães', '🎂', 1), ('Doces', '🍮', 2)) v(nome, emoji, ordem)
where not exists (select 1 from public.categorias);

-- Segurança: só quem entrou com a conta da padaria vê e mexe nos dados
alter table public.categorias enable row level security;
alter table public.pedidos enable row level security;
alter table public.itens_pedido enable row level security;
alter table public.push_aparelhos enable row level security;

drop policy if exists "equipe" on public.categorias;
drop policy if exists "equipe" on public.pedidos;
drop policy if exists "equipe" on public.itens_pedido;
drop policy if exists "equipe" on public.push_aparelhos;
create policy "equipe" on public.categorias for all to authenticated using (true) with check (true);
create policy "equipe" on public.pedidos for all to authenticated using (true) with check (true);
create policy "equipe" on public.itens_pedido for all to authenticated using (true) with check (true);
create policy "equipe" on public.push_aparelhos for all to authenticated using (true) with check (true);

grant select, insert, update, delete on public.categorias, public.pedidos, public.itens_pedido, public.push_aparelhos to authenticated;
revoke all on public.categorias, public.pedidos, public.itens_pedido, public.push_aparelhos from anon;

-- Tempo real: a tela da produção atualiza sozinha quando o balcão salva
do $$
declare t text;
begin
  foreach t in array array['categorias', 'pedidos', 'itens_pedido'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;
