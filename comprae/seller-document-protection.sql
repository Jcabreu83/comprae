create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.seller_document_claims (
  user_id uuid primary key
    references auth.users (id) on delete cascade deferrable initially deferred,
  document_hash bytea not null unique,
  consented_at timestamptz not null default now()
);

alter table private.seller_document_claims enable row level security;
revoke all on table private.seller_document_claims from public, anon, authenticated;

do $$
begin
  if not exists (
    select 1
    from vault.decrypted_secrets
    where name = 'seller_document_hmac_key'
  ) then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'seller_document_hmac_key',
      'Private HMAC key used to prevent duplicate seller documents'
    );
  end if;
end;
$$;

create or replace function private.is_valid_seller_cpf(p_document text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_sum integer := 0;
  v_digit integer;
  v_i integer;
begin
  if p_document !~ '^[0-9]{11}$'
     or p_document = repeat(substr(p_document, 1, 1), 11) then
    return false;
  end if;

  for v_i in 1..9 loop
    v_sum := v_sum + substr(p_document, v_i, 1)::integer * (11 - v_i);
  end loop;
  v_digit := mod(v_sum * 10, 11);
  if v_digit = 10 then
    v_digit := 0;
  end if;
  if substr(p_document, 10, 1)::integer <> v_digit then
    return false;
  end if;

  v_sum := 0;
  for v_i in 1..10 loop
    v_sum := v_sum + substr(p_document, v_i, 1)::integer * (12 - v_i);
  end loop;
  v_digit := mod(v_sum * 10, 11);
  if v_digit = 10 then
    v_digit := 0;
  end if;

  return substr(p_document, 11, 1)::integer = v_digit;
end;
$$;

create or replace function private.is_valid_seller_cnpj(p_document text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_first_weights integer[] := array[5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  v_second_weights integer[] := array[6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  v_sum integer := 0;
  v_remainder integer;
  v_digit integer;
  v_i integer;
begin
  if p_document !~ '^[A-Z0-9]{12}[0-9]{2}$'
     or p_document = repeat(substr(p_document, 1, 1), 14) then
    return false;
  end if;

  for v_i in 1..12 loop
    v_sum := v_sum
      + (ascii(substr(p_document, v_i, 1)) - 48) * v_first_weights[v_i];
  end loop;
  v_remainder := mod(v_sum, 11);
  v_digit := case when v_remainder < 2 then 0 else 11 - v_remainder end;
  if substr(p_document, 13, 1)::integer <> v_digit then
    return false;
  end if;

  v_sum := 0;
  for v_i in 1..13 loop
    v_sum := v_sum
      + (ascii(substr(p_document, v_i, 1)) - 48) * v_second_weights[v_i];
  end loop;
  v_remainder := mod(v_sum, 11);
  v_digit := case when v_remainder < 2 then 0 else 11 - v_remainder end;

  return substr(p_document, 14, 1)::integer = v_digit;
end;
$$;

create or replace function private.register_seller_document(
  p_user_id uuid,
  p_document_type text,
  p_document_number text,
  p_consent boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type text := upper(trim(coalesce(p_document_type, '')));
  v_input text := upper(trim(coalesce(p_document_number, '')));
  v_document text;
  v_secret text;
  v_hash bytea;
begin
  if p_user_id is null then
    raise exception using errcode = '22023', message = 'Seller account is required';
  end if;
  if p_consent is not true then
    raise exception using errcode = '22023', message = 'Document processing consent is required';
  end if;

  if v_type = 'CPF' then
    if v_input !~ '^[0-9./ -]+$' then
      raise exception using errcode = '22023', message = 'Invalid CPF';
    end if;
    v_document := regexp_replace(v_input, '[^0-9]', '', 'g');
    if not private.is_valid_seller_cpf(v_document) then
      raise exception using errcode = '22023', message = 'Invalid CPF';
    end if;
  elsif v_type = 'CNPJ' then
    if v_input !~ '^[A-Z0-9./ -]+$' then
      raise exception using errcode = '22023', message = 'Invalid CNPJ';
    end if;
    v_document := regexp_replace(v_input, '[^A-Z0-9]', '', 'g');
    if not private.is_valid_seller_cnpj(v_document) then
      raise exception using errcode = '22023', message = 'Invalid CNPJ';
    end if;
  else
    raise exception using errcode = '22023', message = 'Invalid document type';
  end if;

  select decrypted_secret
  into v_secret
  from vault.decrypted_secrets
  where name = 'seller_document_hmac_key';

  if v_secret is null then
    raise exception using errcode = '55000', message = 'Seller document protection is not configured';
  end if;

  v_hash := extensions.hmac(
    convert_to(v_type || ':' || v_document, 'UTF8'),
    convert_to(v_secret, 'UTF8'),
    'sha256'
  );

  insert into private.seller_document_claims (user_id, document_hash)
  values (p_user_id, v_hash);
end;
$$;

revoke all on function private.register_seller_document(uuid, text, text, boolean)
  from public, anon, authenticated;
revoke all on function private.is_valid_seller_cpf(text)
  from public, anon, authenticated;
revoke all on function private.is_valid_seller_cnpj(text)
  from public, anon, authenticated;

create or replace function private.capture_seller_document_on_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.raw_user_meta_data := coalesce(new.raw_user_meta_data, '{}'::jsonb);

  if new.raw_user_meta_data ? 'loja'
     or new.raw_user_meta_data ? 'tipo' then
    perform private.register_seller_document(
      new.id,
      new.raw_user_meta_data ->> 'tipo',
      new.raw_user_meta_data ->> 'document_number',
      (new.raw_user_meta_data ->> 'document_consent') = 'true'
    );
  end if;

  new.raw_user_meta_data :=
    new.raw_user_meta_data - 'document_number' - 'document_consent';
  return new;
end;
$$;

revoke all on function private.capture_seller_document_on_signup()
  from public, anon, authenticated;

drop trigger if exists capture_seller_document_on_signup on auth.users;
create trigger capture_seller_document_on_signup
  before insert on auth.users
  for each row execute function private.capture_seller_document_on_signup();

create or replace function public.has_seller_document_claim()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from private.seller_document_claims
    where user_id = (select auth.uid())
  );
$$;

revoke all on function public.has_seller_document_claim() from public, anon;
grant execute on function public.has_seller_document_claim() to authenticated;

create or replace function public.claim_seller_document(
  p_document_number text,
  p_consent boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_document_type text;
  v_store_name text;
begin
  if v_user_id is null then
    raise exception using errcode = '28000', message = 'Authentication is required';
  end if;

  select raw_user_meta_data ->> 'tipo',
         nullif(trim(raw_user_meta_data ->> 'loja'), '')
  into v_document_type, v_store_name
  from auth.users
  where id = v_user_id;

  if v_store_name is null then
    raise exception using errcode = '22023', message = 'Seller profile is required';
  end if;

  perform private.register_seller_document(
    v_user_id,
    v_document_type,
    p_document_number,
    p_consent
  );
exception
  when unique_violation then
    raise exception using
      errcode = 'P0001',
      message = 'Could not confirm this document. Check the details or contact support.';
end;
$$;

revoke all on function public.claim_seller_document(text, boolean) from public, anon;
grant execute on function public.claim_seller_document(text, boolean) to authenticated;

drop policy if exists "Sellers insert their own products" on public.products;
create policy "Sellers insert their own products"
  on public.products for insert
  to authenticated
  with check (
    seller_id = (select auth.uid())
    and (select public.has_seller_document_claim())
  );

drop policy if exists "Sellers update their own products" on public.products;
create policy "Sellers update their own products"
  on public.products for update
  to authenticated
  using (seller_id = (select auth.uid()))
  with check (
    seller_id = (select auth.uid())
    and (select public.has_seller_document_claim())
  );

drop policy if exists "Sellers upload their own product images" on storage.objects;
create policy "Sellers upload their own product images"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.has_seller_document_claim())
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
    and (select public.has_seller_document_claim())
  );
