-- Supabase SQL setup for the e-commerce app
-- Run this script in Supabase SQL Editor.

-- 1) Extensions
create extension if not exists pgcrypto;

-- 2) Products table
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  price numeric(12,2) not null check (price >= 0),
  stock integer not null default 0 check (stock >= 0),
  currency text not null default 'CDF' check (currency in ('CDF', 'USD')),
  image_url text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.products add column if not exists stock integer not null default 0;

-- 3) Store settings table (single row id=1)
create table if not exists public.store_settings (
  id integer primary key,
  shop_name text not null default 'Nova Market',
  logo_url text not null default '',
  address text not null default 'Avenue du Commerce 25, Kinshasa - RDC',
  phone text not null default '+243000000000',
  whatsapp_number text not null default '243000000000',
  whatsapp_link text not null default '',
  default_currency text not null default 'CDF' check (default_currency in ('CDF', 'USD')),
  admin_password text not null default '123',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint store_settings_singleton check (id = 1)
);

-- 3b) Notifications table
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  type text not null default 'info' check (type in ('info', 'success', 'warning', 'error')),
  title text not null,
  message text not null,
  metadata jsonb not null default '{}'::jsonb,
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.notifications add column if not exists is_read boolean not null default false;
alter table public.notifications add column if not exists read_at timestamptz;

insert into public.store_settings (
  id,
  shop_name,
  logo_url,
  address,
  phone,
  whatsapp_number,
  whatsapp_link,
  default_currency,
  admin_password
)
values (
  1,
  'Nova Market',
  '',
  'Avenue du Commerce 25, Kinshasa - RDC',
  '+243000000000',
  '243000000000',
  '',
  'CDF',
  '123'
)
on conflict (id) do nothing;

-- 4) updated_at trigger
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
before update on public.products
for each row execute function public.set_updated_at();

drop trigger if exists trg_store_settings_updated_at on public.store_settings;
create trigger trg_store_settings_updated_at
before update on public.store_settings
for each row execute function public.set_updated_at();

-- 5) Realtime publication (used by postgres_changes in the app)
do $$
begin
  alter publication supabase_realtime add table public.products;
exception
  when duplicate_object then null;
end;
$$;

do $$
begin
  alter publication supabase_realtime add table public.store_settings;
exception
  when duplicate_object then null;
end;
$$;

do $$
begin
  alter publication supabase_realtime add table public.notifications;
exception
  when duplicate_object then null;
end;
$$;

-- 6) Storage bucket for images
insert into storage.buckets (id, name, public)
values ('shop-media', 'shop-media', true)
on conflict (id) do nothing;

-- 7) RLS
alter table public.products enable row level security;
alter table public.store_settings enable row level security;
alter table public.notifications enable row level security;

-- Products policies
drop policy if exists "Public read products" on public.products;
create policy "Public read products"
on public.products
for select
to anon, authenticated
using (true);

drop policy if exists "Public insert products" on public.products;
create policy "Public insert products"
on public.products
for insert
to anon, authenticated
with check (true);

drop policy if exists "Public update products" on public.products;
create policy "Public update products"
on public.products
for update
to anon, authenticated
using (true)
with check (true);

drop policy if exists "Public delete products" on public.products;
create policy "Public delete products"
on public.products
for delete
to anon, authenticated
using (true);

-- Store settings policies
drop policy if exists "Public read store settings" on public.store_settings;
create policy "Public read store settings"
on public.store_settings
for select
to anon, authenticated
using (true);

drop policy if exists "Public upsert store settings" on public.store_settings;
create policy "Public upsert store settings"
on public.store_settings
for insert
to anon, authenticated
with check (id = 1);

drop policy if exists "Public update store settings" on public.store_settings;
create policy "Public update store settings"
on public.store_settings
for update
to anon, authenticated
using (id = 1)
with check (id = 1);

-- Notifications policies
drop policy if exists "Public read notifications" on public.notifications;
create policy "Public read notifications"
on public.notifications
for select
to anon, authenticated
using (true);

drop policy if exists "Public insert notifications" on public.notifications;
create policy "Public insert notifications"
on public.notifications
for insert
to anon, authenticated
with check (true);

drop policy if exists "Public delete notifications" on public.notifications;
create policy "Public delete notifications"
on public.notifications
for delete
to anon, authenticated
using (true);

drop policy if exists "Public update notifications" on public.notifications;
create policy "Public update notifications"
on public.notifications
for update
to anon, authenticated
using (true)
with check (true);

-- 8) Storage policies for shop-media
drop policy if exists "Public read shop-media" on storage.objects;
create policy "Public read shop-media"
on storage.objects
for select
to anon, authenticated
using (bucket_id = 'shop-media');

drop policy if exists "Public upload shop-media" on storage.objects;
create policy "Public upload shop-media"
on storage.objects
for insert
to anon, authenticated
with check (bucket_id = 'shop-media');

drop policy if exists "Public update shop-media" on storage.objects;
create policy "Public update shop-media"
on storage.objects
for update
to anon, authenticated
using (bucket_id = 'shop-media')
with check (bucket_id = 'shop-media');

drop policy if exists "Public delete shop-media" on storage.objects;
create policy "Public delete shop-media"
on storage.objects
for delete
to anon, authenticated
using (bucket_id = 'shop-media');

-- 9) Useful indexes
create index if not exists idx_products_created_at on public.products (created_at desc);
create index if not exists idx_notifications_created_at on public.notifications (created_at desc);

-- 10) Triggered automatic notifications when data changes
create or replace function public.push_app_notification(
  notif_type text,
  notif_title text,
  notif_message text,
  notif_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (type, title, message, metadata)
  values (notif_type, notif_title, notif_message, coalesce(notif_metadata, '{}'::jsonb));
end;
$$;

create or replace function public.cleanup_old_notifications()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Supprime automatiquement les notifications tres anciennes.
  delete from public.notifications
  where created_at < now() - interval '30 days';

  -- Garde une taille raisonnable de la table pour la performance.
  delete from public.notifications
  where id in (
    select id
    from public.notifications
    order by created_at desc
    offset 200
  );

  return new;
end;
$$;

create or replace function public.notify_product_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    perform public.push_app_notification(
      'success',
      'Nouveau produit',
      format('Le produit "%s" a ete ajoute.', new.name),
      jsonb_build_object('product_id', new.id, 'action', 'insert')
    );
    return new;
  elsif tg_op = 'DELETE' then
    perform public.push_app_notification(
      'warning',
      'Produit supprime',
      format('Le produit "%s" a ete retire du catalogue.', old.name),
      jsonb_build_object('product_id', old.id, 'action', 'delete')
    );
    return old;
  else
    perform public.push_app_notification(
      'info',
      'Produit mis a jour',
      format('Le produit "%s" a ete modifie.', new.name),
      jsonb_build_object('product_id', new.id, 'action', 'update')
    );
    return new;
  end if;
end;
$$;

create or replace function public.notify_settings_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.push_app_notification(
    'info',
    'Parametres boutique',
    'Les parametres de la boutique ont ete mis a jour.',
    jsonb_build_object('settings_id', new.id)
  );
  return new;
end;
$$;

drop trigger if exists trg_products_notification on public.products;
create trigger trg_products_notification
after insert or update or delete on public.products
for each row execute function public.notify_product_change();

drop trigger if exists trg_store_settings_notification on public.store_settings;
create trigger trg_store_settings_notification
after update on public.store_settings
for each row execute function public.notify_settings_change();

drop trigger if exists trg_notifications_cleanup on public.notifications;
create trigger trg_notifications_cleanup
after insert on public.notifications
for each statement execute function public.cleanup_old_notifications();
