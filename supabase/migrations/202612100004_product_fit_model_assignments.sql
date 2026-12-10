-- Repair deployments where fit_model settings exist but products lacks the
-- separate fit/model assignment column. Do not infer this from shirt_type.
begin;

alter table public.products
  add column if not exists fit_model text null;

create index if not exists products_fit_model_idx
  on public.products (fit_model);

commit;
