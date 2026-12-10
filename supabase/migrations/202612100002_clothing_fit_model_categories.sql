-- Add clothing fit/models while leaving category_settings.id and existing
-- shirt_type/neck-style rows and product assignments intact.
begin;

alter table public.products
  add column if not exists fit_model text null;

insert into public.category_settings (group_type, label, is_active, sort_order, parent_id, subtitle)
select 'main_category', defaults.label, true, defaults.sort_order, null, defaults.subtitle
from (values
  ('T-Shirts', 10, 'Classic & Everyday Wear'),
  ('Crop Tops', 20, 'Short & Trendy Styles'),
  ('Sweatshirts', 30, 'Comfort & Warm Wear')
) as defaults(label, sort_order, subtitle)
where not exists (
  select 1
  from public.category_settings as existing
  where existing.group_type = 'main_category'
    and lower(trim(existing.label)) = lower(defaults.label)
);

update public.category_settings as main
set sort_order = defaults.sort_order,
    subtitle = coalesce(nullif(trim(main.subtitle), ''), defaults.subtitle)
from (values
  ('T-Shirts', 10, 'Classic & Everyday Wear'),
  ('Crop Tops', 20, 'Short & Trendy Styles'),
  ('Sweatshirts', 30, 'Comfort & Warm Wear')
) as defaults(label, sort_order, subtitle)
where main.group_type = 'main_category'
  and lower(trim(main.label)) = lower(defaults.label);

insert into public.category_settings (group_type, label, is_active, sort_order, parent_id)
select 'fit_model', defaults.label, true, defaults.sort_order, main.id
from (values
  ('T-Shirts', 'Regular Fit T-Shirt', 10),
  ('T-Shirts', 'Oversized T-Shirt', 20),
  ('T-Shirts', 'Boxy Fit T-Shirt', 30),
  ('T-Shirts', 'Relaxed Fit T-Shirt', 40),
  ('Crop Tops', 'Regular Crop Top', 10),
  ('Crop Tops', 'Boxy Crop Top', 20),
  ('Crop Tops', 'Oversized Crop Top', 30),
  ('Crop Tops', 'Drawstring Crop Top', 40),
  ('Sweatshirts', 'Regular Sweatshirt', 10),
  ('Sweatshirts', 'Oversized Sweatshirt', 20)
) as defaults(main_label, label, sort_order)
join public.category_settings as main
  on main.group_type = 'main_category'
  and lower(trim(main.label)) = lower(defaults.main_label)
where not exists (
  select 1
  from public.category_settings as existing
  where existing.group_type = 'fit_model'
    and existing.parent_id = main.id
    and lower(trim(existing.label)) = lower(defaults.label)
);

update public.category_settings as fit
set sort_order = defaults.sort_order
from (values
  ('T-Shirts', 'Regular Fit T-Shirt', 10),
  ('T-Shirts', 'Oversized T-Shirt', 20),
  ('T-Shirts', 'Boxy Fit T-Shirt', 30),
  ('T-Shirts', 'Relaxed Fit T-Shirt', 40),
  ('Crop Tops', 'Regular Crop Top', 10),
  ('Crop Tops', 'Boxy Crop Top', 20),
  ('Crop Tops', 'Oversized Crop Top', 30),
  ('Crop Tops', 'Drawstring Crop Top', 40),
  ('Sweatshirts', 'Regular Sweatshirt', 10),
  ('Sweatshirts', 'Oversized Sweatshirt', 20)
) as defaults(main_label, label, sort_order)
join public.category_settings as main
  on main.group_type = 'main_category'
  and lower(trim(main.label)) = lower(defaults.main_label)
where fit.group_type = 'fit_model'
  and fit.parent_id = main.id
  and lower(trim(fit.label)) = lower(defaults.label);

-- Neck styles remain independent; remove only their obsolete parent links.
update public.category_settings
set parent_id = null
where group_type = 'shirt_type'
  and parent_id is not null;

-- Legacy product assignments stay with T-Shirts; fit_model stays NULL until an
-- admin explicitly assigns a model.
update public.products
set main_category = 'T-Shirts'
where main_category is null or trim(main_category) = '';

create index if not exists category_settings_fit_model_parent_idx
  on public.category_settings (group_type, parent_id, is_active, sort_order);
create index if not exists products_fit_model_idx
  on public.products (fit_model);

commit;
