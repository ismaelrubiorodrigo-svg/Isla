-- ISLA · esquema de Supabase
-- Pégalo entero en Supabase → SQL Editor → New query → Run.

-- 1. Quién puede entrar en ISLA
create table if not exists public.miembros (
  email text primary key,
  nombre text
);

insert into public.miembros (email, nombre) values
  ('ismaelrubiorodrigo@gmail.com', 'Isma'),
  ('carlasanchezvillalmanzo@gmail.com', 'Carla')
on conflict (email) do nothing;

-- 2. Todos los datos de la app (recetas, ingredientes, menú, compra, tareas, cumpleaños…)
--    Cada fila es un "documento": path = "coleccion/id", data = su contenido en JSON.
create table if not exists public.docs (
  path text primary key,
  col text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
create index if not exists docs_col_idx on public.docs (col);

-- 3. Seguridad: solo los miembros pueden leer y escribir
create or replace function public.es_miembro() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.miembros where lower(email) = lower(auth.jwt() ->> 'email'));
$$;

alter table public.miembros enable row level security;
alter table public.docs enable row level security;

drop policy if exists "miembros leen miembros" on public.miembros;
create policy "miembros leen miembros" on public.miembros for select to authenticated using (public.es_miembro());

drop policy if exists "miembros leen" on public.docs;
drop policy if exists "miembros crean" on public.docs;
drop policy if exists "miembros editan" on public.docs;
drop policy if exists "miembros borran" on public.docs;
create policy "miembros leen"   on public.docs for select to authenticated using (public.es_miembro());
create policy "miembros crean"  on public.docs for insert to authenticated with check (public.es_miembro());
create policy "miembros editan" on public.docs for update to authenticated using (public.es_miembro()) with check (public.es_miembro());
create policy "miembros borran" on public.docs for delete to authenticated using (public.es_miembro());

-- 4. Tiempo real (lo que cambia uno lo ve el otro al momento)
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; end $$;
