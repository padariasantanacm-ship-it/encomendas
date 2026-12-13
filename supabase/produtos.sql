-- PRODUTOS — lista de produtos com preço e "tem / acabou" (rode depois do banco.sql). Pode rodar de novo sem duplicar.
create table if not exists public.produtos (
  id bigint generated always as identity primary key,
  categoria_id bigint references public.categorias(id),
  nome text not null,
  detalhe text,
  preco numeric(10,2),
  unidade text not null default 'unidade',
  disponivel boolean not null default true,
  ordem int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.produtos enable row level security;
drop policy if exists "equipe" on public.produtos;
create policy "equipe" on public.produtos for all to authenticated using (true) with check (true);
grant select, insert, update, delete on public.produtos to authenticated;
revoke all on public.produtos from anon;
do $$ begin
  alter publication supabase_realtime add table public.produtos;
exception when duplicate_object then null; end $$;

-- produtos que a padaria já passou (só entra se a tabela estiver vazia)
insert into public.produtos (categoria_id, nome, detalhe, preco, unidade, ordem)
select (select id from public.categorias where nome = v.aba limit 1), v.nome, v.detalhe, v.preco, v.unidade, v.ordem
from (values
  ('Pães', 'Pão massa fina', 'de cachorro-quente', 0.50, 'unidade', 1),
  ('Pães', 'Pão francês', null, 0.50, 'unidade', 2),
  ('Pães', 'Pão boliviano', null, 0.50, 'unidade', 3),
  ('Pães', 'Pão molhete', 'com açúcar em cima', 0.50, 'unidade', 4),
  ('Pães', 'Pão doce', null, 0.50, 'unidade', 5),
  ('Pães', 'Pão com queijo em cima', null, 0.50, 'unidade', 6),
  ('Pães', 'Pão de queijo', null, 0.50, 'unidade', 7),
  ('Pães', 'Pão manual', null, 0.50, 'unidade', 8),
  ('Pães', 'Pão amanteigado', null, 1.00, 'unidade', 9),
  ('Pães', 'Pão de hambúrguer', null, 1.00, 'unidade', 10),
  ('Pães', 'Pão caseiro', null, 9.00, 'unidade', 11),
  ('Pães', 'Torrada de pão de sal', null, 5.00, 'pacote', 12),
  ('Pães', 'Torrada de pão doce', null, 5.00, 'pacote', 13),
  ('Pães', 'Bisnaguinha', null, 7.00, 'pacote', 14),
  ('Salgados', 'Quibe', 'mini salgadinho · R$ 1,00 a unidade', 100.00, 'cento', 1),
  ('Salgados', 'Coxinha de frango', 'mini salgadinho · R$ 1,00 a unidade', 100.00, 'cento', 2),
  ('Salgados', 'Enroladinho de salsicha', 'mini salgadinho · R$ 1,00 a unidade', 100.00, 'cento', 3),
  ('Salgados', 'Pastel', 'frango, queijo, carne ou presunto com queijo · R$ 1,00 a unidade', 100.00, 'cento', 4),
  ('Salgados', 'Risole', 'frango, queijo, carne ou presunto com queijo · R$ 1,00 a unidade', 100.00, 'cento', 5),
  ('Salgados', 'Bolinha de queijo', 'mini salgadinho · R$ 1,00 a unidade', 100.00, 'cento', 6),
  ('Salgados', 'Torta', 'frango ou carne · R$ 1,00 a unidade', 100.00, 'cento', 7),
  ('Salgados', 'Mini pizza', 'mini salgadinho · R$ 1,00 a unidade', 100.00, 'cento', 8),
  ('Bolos', 'Bolo de fubá de milho', null, 15.00, 'unidade', 1),
  ('Bolos', 'Bolo de milho', null, 15.00, 'unidade', 2),
  ('Bolos', 'Bolo de mandioca', null, 15.00, 'unidade', 3),
  ('Bolos', 'Bolo de trigo', null, 15.00, 'unidade', 4),
  ('Bolos', 'Bolo formigueiro', null, 15.00, 'unidade', 5),
  ('Bolos', 'Bolo de chocolate', null, 15.00, 'unidade', 6),
  ('Bolos', 'Bolo de cenoura', null, 15.00, 'unidade', 7)
) as v(aba, nome, detalhe, preco, unidade, ordem)
where not exists (select 1 from public.produtos);

-- grupos dentro da aba (ex.: Salgados → "Mini salgados")
alter table public.produtos add column if not exists grupo text;
update public.produtos set grupo = 'Mini salgados'
where grupo is null and unidade = 'cento' and categoria_id = (select id from public.categorias where nome = 'Salgados' limit 1);
