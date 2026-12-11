create table public.receipt_ocr_pilot_metrics (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  receipt_upload_id integer references public.receipt_uploads(id) on delete set null,
  baseline_provider text,
  baseline_status text not null,
  baseline_ms integer not null,
  candidate_model text not null,
  candidate_status text not null,
  candidate_ms integer,
  candidate_completion_tokens integer,
  reference_comparison text,
  amount_comparison text,
  date_comparison text,
  time_comparison text
);

alter table public.receipt_ocr_pilot_metrics enable row level security;
revoke all on public.receipt_ocr_pilot_metrics from anon, authenticated;
grant select, insert on public.receipt_ocr_pilot_metrics to service_role;

create index receipt_ocr_pilot_metrics_created_at_idx
  on public.receipt_ocr_pilot_metrics (created_at);
create index receipt_ocr_pilot_metrics_upload_idx
  on public.receipt_ocr_pilot_metrics (receipt_upload_id);
