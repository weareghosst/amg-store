-- Dados operacionais acessíveis somente pelo servidor da loja.
create schema amg;
revoke all on schema amg from public;
create table amg.newsletter(email text primary key, joined timestamptz not null default now());
create table amg.devices(digest text primary key, seen timestamptz not null default now());
create table amg.challenges(id uuid primary key default gen_random_uuid(), answer text not null, expires timestamptz not null default now()+ interval '5 minutes');
create table amg.profiles(user_id uuid primary key references public.users(id) on delete cascade, address text not null default '', favorites jsonb not null default '[]', cart jsonb not null default '{}', revision integer not null default 0);
create table amg.quotes(
 id uuid primary key default gen_random_uuid(), user_id uuid references public.users(id) on delete set null,
 items jsonb not null, details jsonb not null, stage text not null default 'Solicitado',
 created timestamptz not null default now(), updated timestamptz not null default now());
create index quotes_by_account on amg.quotes(user_id,created desc);
create table amg.promotions(
 id uuid primary key default gen_random_uuid(), title text not null, body text not null, product_id uuid references public.products(id) on delete cascade,
 coupon text, ends timestamptz not null, visible boolean not null default true, created timestamptz not null default now());
create table amg.campaigns(
 id uuid primary key default gen_random_uuid(), title text not null, body text not null,
 product_id uuid not null references public.products(id) on delete cascade,
 due timestamptz not null, next_attempt timestamptz, attempts integer not null default 0, sent timestamptz);
create index campaign_next on amg.campaigns(next_attempt) where sent is null;
create table amg.metrics(day date not null default current_date, kind text not null, item text not null, total bigint not null default 1, primary key(day,kind,item));
create table amg.reviews(user_id uuid references public.users(id) on delete cascade, product_id uuid references public.products(id) on delete cascade, stars smallint not null check(stars between 1 and 5), body text not null, approved boolean not null default false, created timestamptz not null default now(), primary key(user_id,product_id));
create index reviews_by_product on amg.reviews(product_id,approved);
do $$ declare t text; begin
 foreach t in array array['newsletter','devices','challenges','profiles','quotes','promotions','campaigns','metrics','reviews'] loop
 execute format('alter table amg.%I enable row level security',t);
 end loop;
end $$;
revoke all on all tables in schema amg from public;
