create table if not exists tenants (
  id text primary key,                 -- hash of the TMS key, never the key itself
  label text not null,                 -- live, eval or sim
  key_enc text not null,               -- TMS key, AES-256-GCM
  hits timestamptz[] not null default '{}',  -- calls in the last minute, shared by every server
  blocked_until timestamptz,           -- set from Retry-After
  sync_page int not null default 1,
  synced_at timestamptz,
  tick_until timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists shipments (
  tenant_id text not null references tenants(id),
  awb text not null,
  ndr_id text not null,
  brand text not null,
  reason_code text not null,
  courier_remark text,
  attempt_no int,
  attempted_at timestamptz not null,
  payment_mode text,
  cod_amount int,
  customer_name text,
  phone text,
  phone_hash text,
  preferred_language text,
  address jsonb not null,
  items jsonb not null default '[]',
  status text not null default 'NDR',
  next_attempt jsonb,
  payment_link text,
  opted_out boolean not null default false,
  primary key (tenant_id, awb)
);
create table if not exists conversations (
  id text primary key,
  tenant_id text not null,
  awb text not null,
  source text not null check (source in ('live', 'try', 'eval', 'sim')),
  language text not null,
  control text not null default 'bot' check (control in ('bot', 'human')),
  state jsonb not null,
  stage text not null,
  outcome text,
  human_reason text,
  reminders int not null default 0,
  started_at timestamptz not null default now(),
  last_bot_at timestamptz,
  last_customer_at timestamptz,
  resolved_at timestamptz,
  busy_until timestamptz,
  foreign key (tenant_id, awb) references shipments(tenant_id, awb)
);
create index if not exists conversations_recent on conversations (started_at desc);
create table if not exists messages (
  id bigserial primary key,
  conversation_id text not null references conversations(id),
  sender text not null check (sender in ('bot', 'customer', 'ops')),
  text text not null,
  at timestamptz not null default now()
);
create index if not exists messages_by_conversation on messages (conversation_id, id);
create table if not exists tms_writes (
  id bigserial primary key,
  tenant_id text not null,
  awb text not null,
  ndr_id text not null,
  conversation_id text,
  grp text not null,                   -- reattempt and rto share 'final', so only one of them can ever exist
  action text not null,
  body jsonb not null,
  idem_key text not null,
  status text not null default 'pending' check (status in ('pending', 'done', 'rejected')),
  error text,
  created_at timestamptz not null default now(),
  done_at timestamptz,
  unique (tenant_id, ndr_id, grp)
);
create table if not exists events (
  id bigserial primary key,
  tenant_id text not null,
  awb text not null,
  at timestamptz not null default now(),
  kind text not null,
  detail text not null default ''
);
create index if not exists events_by_shipment on events (tenant_id, awb, id);
create table if not exists opt_outs (
  phone_hash text primary key,
  at timestamptz not null default now()
);
create table if not exists brand_config (
  brand text primary key,
  tone text not null default 'friendly' check (tone in ('friendly', 'formal')),
  actions text[] not null default '{reattempt,address,prepaid,rto}',
  languages text[] not null default '{en,hi,hinglish,ta}'
);
create table if not exists ai_calls (
  id bigserial primary key,
  at timestamptz not null default now(),
  conversation_id text,
  model text not null,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cost_usd double precision not null default 0,
  ms int not null default 0,
  ok boolean not null
);
create table if not exists rate_hits (
  bucket text not null,
  at timestamptz not null default now()
);
create index if not exists rate_hits_bucket on rate_hits (bucket, at);
-- Voice call after an unanswered reminder: ringing, answered, missed or ended.
alter table conversations add column if not exists call text check (call in ('ringing', 'answered', 'missed', 'ended'));
alter table conversations add column if not exists call_at timestamptz;
-- A parcel can fail twice. Each failure gets its own chat.
alter table conversations add column if not exists ndr_id text;
update conversations c set ndr_id = s.ndr_id from shipments s where c.ndr_id is null and s.tenant_id = c.tenant_id and s.awb = c.awb;
drop index if exists one_live_conversation;
create unique index if not exists one_live_conversation_per_failure on conversations (tenant_id, awb, ndr_id) where source = 'live';
-- How many times this write was changed. It is part of the key, so that a corrected address is a new write to the TMS.
alter table tms_writes add column if not exists rev int not null default 0;
-- The visitor on /try asked us to lose the next TMS answer.
alter table conversations add column if not exists drill boolean not null default false;
