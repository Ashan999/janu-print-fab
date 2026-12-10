-- Rename filter labels without leaving existing product, pricing or stock
-- references attached to the previous label.
begin;

create or replace function public.rename_visual_filter_option(
  p_category_id text,
  p_new_label text
)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  current_option public.category_settings%rowtype;
  parent_label text;
begin
  if p_new_label is null or trim(p_new_label) = '' then
    raise exception using errcode = '22023', message = 'Filter name cannot be empty.';
  end if;

  select *
  into current_option
  from public.category_settings
  where id::text = p_category_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Filter option was not found or cannot be edited.';
  end if;

  if current_option.group_type not in ('main_category', 'fit_model', 'shirt_type') then
    raise exception using errcode = '22023', message = 'This category setting cannot be renamed as a gallery filter.';
  end if;

  if current_option.group_type = 'main_category'
    and lower(current_option.label) = lower('T-Shirts') then
    raise exception using errcode = '22023', message = 'The default T-Shirts category name cannot be changed.';
  end if;

  if exists (
    select 1
    from public.category_settings as existing
    where existing.group_type = current_option.group_type
      and existing.parent_id is not distinct from current_option.parent_id
      and lower(trim(existing.label)) = lower(trim(p_new_label))
      and existing.id::text <> p_category_id
  ) then
    raise exception using errcode = '23505', message = 'A filter with that name already exists in this group.';
  end if;

  if current_option.label = trim(p_new_label) then
    return;
  end if;

  if current_option.group_type = 'main_category' then
    update public.products as product
    set main_category = trim(p_new_label)
    where coalesce(nullif(trim(product.main_category), ''), 'T-Shirts') = current_option.label;
  elsif current_option.group_type = 'fit_model' then
    select main.label
    into parent_label
    from public.category_settings as main
    where main.id = current_option.parent_id
      and main.group_type = 'main_category';

    if parent_label is null then
      raise exception using errcode = '23503', message = 'Fit/model must belong to a main category.';
    end if;

    update public.products as product
    set fit_model = trim(p_new_label)
    where product.fit_model = current_option.label
      and coalesce(nullif(trim(product.main_category), ''), 'T-Shirts') = parent_label;
  else
    update public.products as product
    set shirt_type = trim(p_new_label)
    where product.shirt_type = current_option.label;

    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'products'
        and column_name = 'garment_category'
    ) then
      execute 'update public.products set garment_category = $1 where garment_category = $2'
        using trim(p_new_label), current_option.label;
    end if;

    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'pricing_rules'
        and column_name = 't_shirt_type'
    ) then
      execute 'update public.pricing_rules set t_shirt_type = $1 where t_shirt_type = $2'
        using trim(p_new_label), current_option.label;
    end if;

    if to_regclass('public.garment_stock_variants') is not null
      and exists (
        select 1 from information_schema.columns
        where table_schema = 'public'
          and table_name = 'garment_stock_variants'
          and column_name = 'category'
      ) then
      execute 'update public.garment_stock_variants set category = $1 where category = $2'
        using trim(p_new_label), current_option.label;
    end if;
  end if;

  update public.category_settings
  set label = trim(p_new_label)
  where id::text = p_category_id;
end;
$$;

revoke all on function public.rename_visual_filter_option(text, text) from public;
grant execute on function public.rename_visual_filter_option(text, text) to authenticated;

commit;
