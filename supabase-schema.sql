-- שריון סוזי: יצירת טבלת השריונים והמדיניות.
-- מריצים פעם אחת ב-Supabase: SQL Editor -> New query -> להדביק -> Run.

create extension if not exists btree_gist;

create table if not exists public.reservations (
  id uuid primary key default gen_random_uuid(),
  participant text not null check (participant in ('אבא','אמא','רננה','אלישיב','איתי','ינון')),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  destination text,
  km numeric,
  toll numeric not null default 0,
  cost numeric not null default 0,
  via_highway6 boolean not null default false,
  round_trip boolean not null default true,
  note text,
  paid boolean not null default false,
  created_at timestamptz not null default now(),
  -- מניעת חפיפת שריונים גם במסד עצמו, לא רק באפליקציה
  constraint reservations_no_overlap
    exclude using gist (tstzrange(starts_at, ends_at) with &&)
);

alter table public.reservations enable row level security;

-- אפליקציה משפחתית בלי התחברות: כל מי שיש לו את הקישור והמפתח הציבורי
-- יכול לקרוא ולכתוב שריונים. אל תשתפו את הקישור מחוץ למשפחה.
drop policy if exists "family read" on public.reservations;
drop policy if exists "family insert" on public.reservations;
drop policy if exists "family update" on public.reservations;
drop policy if exists "family delete" on public.reservations;

create policy "family read"   on public.reservations for select to anon using (true);
create policy "family insert" on public.reservations for insert to anon with check (true);
create policy "family update" on public.reservations for update to anon using (true) with check (true);
create policy "family delete" on public.reservations for delete to anon using (true);
