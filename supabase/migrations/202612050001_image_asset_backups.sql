-- Janu Print FAB: private original print-file backups for catalog images.
-- Additive only: does not alter existing products, product_images, orders,
-- customer-designs, payment-slips, or existing gallery image URLs.
-- Apply after 202611280006_complete_janu_print_setup.sql.

begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'print-originals',
  'print-originals',
  false,
  26214400,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists jpf_print_originals_admin_select on storage.objects;
create policy jpf_print_originals_admin_select on storage.objects
  for select to authenticated
  using (bucket_id = 'print-originals' and (select public.jpf_app_is_admin()));

drop policy if exists jpf_print_originals_admin_insert on storage.objects;
create policy jpf_print_originals_admin_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'print-originals' and (select public.jpf_app_is_admin()));

drop policy if exists jpf_print_originals_admin_update on storage.objects;
create policy jpf_print_originals_admin_update on storage.objects
  for update to authenticated
  using (bucket_id = 'print-originals' and (select public.jpf_app_is_admin()))
  with check (bucket_id = 'print-originals' and (select public.jpf_app_is_admin()));

drop policy if exists jpf_print_originals_admin_delete on storage.objects;
create policy jpf_print_originals_admin_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'print-originals' and (select public.jpf_app_is_admin()));

drop policy if exists jpf_print_originals_select_guard on storage.objects;
create policy jpf_print_originals_select_guard on storage.objects
  as restrictive for select to anon, authenticated
  using (bucket_id <> 'print-originals' or (select public.jpf_app_is_admin()));

drop policy if exists jpf_print_originals_insert_guard on storage.objects;
create policy jpf_print_originals_insert_guard on storage.objects
  as restrictive for insert to anon, authenticated
  with check (bucket_id <> 'print-originals' or (select public.jpf_app_is_admin()));

drop policy if exists jpf_print_originals_update_guard on storage.objects;
create policy jpf_print_originals_update_guard on storage.objects
  as restrictive for update to anon, authenticated
  using (bucket_id <> 'print-originals' or (select public.jpf_app_is_admin()))
  with check (bucket_id <> 'print-originals' or (select public.jpf_app_is_admin()));

drop policy if exists jpf_print_originals_delete_guard on storage.objects;
create policy jpf_print_originals_delete_guard on storage.objects
  as restrictive for delete to anon, authenticated
  using (bucket_id <> 'print-originals' or (select public.jpf_app_is_admin()));

create table if not exists public.image_asset_backups (
  id uuid primary key,
  product_id uuid not null references public.products(id) on delete cascade,
  role text not null default 'detail'
    check (role in ('main', 'front', 'back', 'detail', 'model')),
  sort_order integer not null default 0 check (sort_order >= 0),
  public_bucket text not null default 'gallery-images'
    check (public_bucket = 'gallery-images'),
  public_path text not null,
  thumbnail_path text not null,
  original_bucket text not null default 'print-originals'
    check (original_bucket = 'print-originals'),
  original_path text not null,
  original_filename text not null,
  original_mime_type text not null
    check (original_mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  original_size_bytes bigint not null check (original_size_bytes > 0),
  webp_size_bytes bigint not null check (webp_size_bytes > 0),
  thumbnail_size_bytes bigint not null check (thumbnail_size_bytes > 0),
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  original_width integer not null check (original_width > 0),
  original_height integer not null check (original_height > 0),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint image_asset_backups_public_path_unique unique (public_path),
  constraint image_asset_backups_original_path_unique unique (original_path)
);

create index if not exists image_asset_backups_product_created_idx
  on public.image_asset_backups (product_id, created_at desc);

alter table public.image_asset_backups enable row level security;

revoke all on public.image_asset_backups from anon, authenticated;
grant select, insert, delete on public.image_asset_backups to authenticated;

drop policy if exists jpf_image_asset_backups_admin_select on public.image_asset_backups;
create policy jpf_image_asset_backups_admin_select on public.image_asset_backups
  for select to authenticated
  using ((select public.jpf_app_is_admin()));

drop policy if exists jpf_image_asset_backups_admin_insert on public.image_asset_backups;
create policy jpf_image_asset_backups_admin_insert on public.image_asset_backups
  for insert to authenticated
  with check ((select public.jpf_app_is_admin()) and created_by = (select auth.uid()));

drop policy if exists jpf_image_asset_backups_admin_delete on public.image_asset_backups;
create policy jpf_image_asset_backups_admin_delete on public.image_asset_backups
  for delete to authenticated
  using ((select public.jpf_app_is_admin()));

commit;
