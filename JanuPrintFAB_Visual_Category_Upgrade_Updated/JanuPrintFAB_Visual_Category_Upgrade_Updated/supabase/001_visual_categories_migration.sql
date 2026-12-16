-- Janu Print FAB: additive 2-level visual category migration.
-- Run manually in Supabase SQL Editor before deploying frontend changes.
begin;

alter table public.category_settings
  add column if not exists parent_id uuid null references public.category_settings(id) on delete cascade,
  add column if not exists subtitle text null,
  add column if not exists image_url text null;

alter table public.products
  add column if not exists main_category text not null default 'T-Shirts';

insert into public.category_settings (group_type, label, is_active, sort_order, parent_id, subtitle)
select 'main_category', 'T-Shirts', true, 10, null, 'Classic & Everyday Wear'
where not exists (
  select 1 from public.category_settings
  where group_type = 'main_category' and lower(trim(label)) = 't-shirts'
);

update public.category_settings child
set parent_id = parent.id
from public.category_settings parent
where parent.group_type = 'main_category'
  and lower(trim(parent.label)) = 't-shirts'
  and child.group_type = 'shirt_type'
  and child.parent_id is null
  and lower(trim(child.label)) in (
    'crew neck','v-neck','polo','henley','scoop neck','boat neck','off-shoulder'
  );

update public.products
set main_category = 'T-Shirts'
where main_category is null or trim(main_category) = '';

create index if not exists category_settings_parent_id_idx on public.category_settings(parent_id);
create index if not exists category_settings_group_active_idx on public.category_settings(group_type,is_active,sort_order);
create index if not exists products_main_category_idx on public.products(main_category);

commit;

-- Preserve existing RLS. Public users should only SELECT categories;
-- category INSERT/UPDATE/DELETE must remain admin-only.
