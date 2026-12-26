create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references auth.users (id) on delete cascade,
  store_name text not null check (char_length(trim(store_name)) between 2 and 80),
  name text not null check (char_length(trim(name)) between 2 and 120),
  category text not null check (category in ('Eletrônicos', 'Moda', 'Casa', 'Beleza', 'Esportes', 'Outros')),
  description text not null check (char_length(trim(description)) between 1 and 2000),
  price numeric(12, 2) not null check (price > 0),
  stock integer not null check (stock > 0),
  image_url text check (image_url is null or image_url ~ '^https?://'),
  image_path text,
  image_urls text[] not null default '{}'::text[],
  image_paths text[] not null default '{}'::text[],
  status text not null default 'published' check (status in ('published', 'draft')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.products add column if not exists image_path text;
alter table public.products add column if not exists image_urls text[] not null default '{}'::text[];
alter table public.products add column if not exists image_paths text[] not null default '{}'::text[];
update public.products
set image_urls = array[image_url]
where cardinality(image_urls) = 0 and image_url is not null;
update public.products
set image_paths = array[image_path]
where cardinality(image_paths) = 0 and image_path is not null;
alter table public.products enable row level security;

grant select on public.products to anon, authenticated;
grant insert, update, delete on public.products to authenticated;

drop policy if exists "Published products are public; sellers see their own" on public.products;
create policy "Published products are public; sellers see their own"
  on public.products for select
  using (status = 'published' or seller_id = (select auth.uid()));

drop policy if exists "Sellers insert their own products" on public.products;
create policy "Sellers insert their own products"
  on public.products for insert
  to authenticated
  with check (seller_id = (select auth.uid()));

drop policy if exists "Sellers update their own products" on public.products;
create policy "Sellers update their own products"
  on public.products for update
  to authenticated
  using (seller_id = (select auth.uid()))
  with check (seller_id = (select auth.uid()));

drop policy if exists "Sellers delete their own products" on public.products;
create policy "Sellers delete their own products"
  on public.products for delete
  to authenticated
  using (seller_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-images',
  'product-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Anyone can view product images" on storage.objects;
create policy "Anyone can view product images"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'product-images');

drop policy if exists "Sellers upload their own product images" on storage.objects;
create policy "Sellers upload their own product images"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Sellers update their own product images" on storage.objects;
create policy "Sellers update their own product images"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Sellers delete their own product images" on storage.objects;
create policy "Sellers delete their own product images"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
