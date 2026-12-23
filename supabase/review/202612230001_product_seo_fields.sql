-- REVIEW ONLY: do not apply until approved and reviewed against the live schema.
-- Additive SEO fields; existing order, pricing, stock and admin policies are preserved.
begin;

alter table public.products
  add column if not exists slug text,
  add column if not exists is_published boolean not null default true,
  add column if not exists description text,
  add column if not exists seo_title text,
  add column if not exists seo_description text;

-- Backfill stable, unique slugs for existing products. ID suffixes prevent collisions.
update public.products
set slug = coalesce(
  left(nullif(trim(both '-' from regexp_replace(lower(coalesce(title, '')), '[^a-z0-9]+', '-', 'g')), ''), 120),
  'product'
) || '-' || regexp_replace(id::text, '[^a-zA-Z0-9-]', '', 'g')
where slug is null or btrim(slug) = '';

alter table public.products alter column slug set not null;
create unique index if not exists products_slug_unique on public.products (slug);
create index if not exists products_public_sitemap_idx
  on public.products (is_published, is_active, slug);

create or replace function public.jpf_set_product_slug()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  base_slug text;
  id_suffix text;
  normalized_slug text;
begin
  if tg_op = 'UPDATE' then
    -- Admin retries may submit NULL/blank while re-saving an existing row.
    -- Treat that as "keep current slug"; never regenerate on UPDATE.
    if new.slug is null or btrim(new.slug) = '' then
      new.slug := old.slug;
      return new;
    end if;

    normalized_slug := trim(both '-' from regexp_replace(lower(btrim(new.slug)), '[^a-z0-9]+', '-', 'g'));
    if normalized_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(normalized_slug) > 160 then
      raise exception 'Product slug must be 1-160 lowercase letters, numbers and single hyphens';
    end if;
    if normalized_slug is distinct from old.slug then
      raise exception 'Product slugs are immutable after creation; keep the existing URL to prevent broken links';
    end if;
    new.slug := old.slug;
    return new;
  end if;

  -- INSERT only: generate a stable title + ID slug when none was provided.
  if new.slug is null or btrim(new.slug) = '' then
    base_slug := trim(both '-' from regexp_replace(lower(coalesce(new.title, '')), '[^a-z0-9]+', '-', 'g'));
    if base_slug = '' then base_slug := 'product'; end if;
    id_suffix := regexp_replace(new.id::text, '[^a-zA-Z0-9-]', '', 'g');
    if id_suffix is null or id_suffix = '' then
      raise exception 'A product ID is required to generate a stable slug';
    end if;
    new.slug := left(base_slug, 120) || '-' || id_suffix;
  else
    new.slug := trim(both '-' from regexp_replace(lower(btrim(new.slug)), '[^a-z0-9-]+', '-', 'g'));
  end if;

  if new.slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(new.slug) > 160 then
    raise exception 'Product slug must be 1-160 lowercase letters, numbers and single hyphens';
  end if;
  return new;
end;
$$;

drop trigger if exists jpf_products_slug_before_write on public.products;
create trigger jpf_products_slug_before_write
before insert or update of slug on public.products
for each row execute function public.jpf_set_product_slug();

-- Existing policies remain in place. These restrictive guards ensure anon/public
-- sessions cannot read unpublished product or image rows, even through another
-- permissive policy. Admin access continues through the existing admin check.
drop policy if exists jpf_products_published_public_guard on public.products;
create policy jpf_products_published_public_guard on public.products
  as restrictive for select to anon, authenticated
  using (is_published = true or (select public.jpf_app_is_admin()));

drop policy if exists jpf_product_images_published_public_guard on public.product_images;
create policy jpf_product_images_published_public_guard on public.product_images
  as restrictive for select to anon, authenticated
  using (
    (select public.jpf_app_is_admin())
    or exists (
      select 1 from public.products p
      where p.id = product_images.product_id
        and p.is_active = true
        and p.is_published = true
    )
  );

commit;
