begin;

insert into public.category_settings (group_type, label, is_active, sort_order)
select 'shirt_type', defaults.label, true,
  (select coalesce(max(existing.sort_order), -1) + 1
   from public.category_settings existing
   where existing.group_type = 'shirt_type') + defaults.sort_order
from (values
  ('T-shirt', 0),
  ('Crew neck', 1),
  ('V-neck', 2),
  ('Polo', 3),
  ('Henley', 4),
  ('Scoop neck', 5),
  ('Boat neck', 6),
  ('Off-shoulder', 7),
  ('Frock', 8),
  ('Girls'' high neck top', 9),
  ('Undergarment', 10)
) as defaults(label, sort_order)
where not exists (
  select 1 from public.category_settings existing
  where existing.group_type = 'shirt_type'
    and lower(existing.label) = lower(defaults.label)
);

commit;
