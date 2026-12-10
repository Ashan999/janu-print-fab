-- Add visual main categories and parent-linked styles without replacing
-- existing category rows, product data, or category authorization policies.
begin;

-- Match parent_id to the existing id type instead of assuming or changing it.
do $$
declare
  category_id_type text;
begin
  select format_type(attribute.atttypid, attribute.atttypmod)
  into category_id_type
  from pg_attribute as attribute
  where attribute.attrelid = 'public.category_settings'::regclass
    and attribute.attname = 'id'
    and not attribute.attisdropped;

  if category_id_type is null then
    raise exception 'Could not determine public.category_settings.id type';
  end if;

  execute format(
    'alter table public.category_settings add column if not exists parent_id %s',
    category_id_type
  );

  if not exists (
    select 1
    from pg_constraint as constraint_row
    join pg_attribute as attribute
      on attribute.attrelid = constraint_row.conrelid
      and attribute.attnum = any(constraint_row.conkey)
    where constraint_row.conrelid = 'public.category_settings'::regclass
      and constraint_row.confrelid = 'public.category_settings'::regclass
      and constraint_row.contype = 'f'
      and attribute.attname = 'parent_id'
  ) then
    alter table public.category_settings
      add constraint category_settings_parent_id_fkey
      foreign key (parent_id) references public.category_settings(id) on delete cascade;
  end if;
end $$;

alter table public.category_settings
  add column if not exists subtitle text null,
  add column if not exists image_url text null;

alter table public.products
  add column if not exists main_category text not null default 'T-Shirts';

insert into public.category_settings (group_type, label, is_active, sort_order, parent_id, subtitle)
select 'main_category', 'T-Shirts', true, 10, null, 'Classic & Everyday Wear'
where not exists (
  select 1
  from public.category_settings
  where group_type = 'main_category'
    and lower(trim(label)) = 't-shirts'
);

-- Keep every existing style available under the default main category.
update public.category_settings as style
set parent_id = main.id
from public.category_settings as main
where main.group_type = 'main_category'
  and lower(trim(main.label)) = 't-shirts'
  and style.group_type = 'shirt_type'
  and style.parent_id is null;

update public.products
set main_category = 'T-Shirts'
where main_category is null or trim(main_category) = '';

create index if not exists category_settings_parent_id_idx
  on public.category_settings (parent_id);
create index if not exists category_settings_group_active_idx
  on public.category_settings (group_type, is_active, sort_order);
create index if not exists products_main_category_idx
  on public.products (main_category);

commit;
