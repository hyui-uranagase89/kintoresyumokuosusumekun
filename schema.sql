-- 筋トレ種目おすすめ君：テーブルと RLS（何度実行してもOK）

-- 記録
create table if not exists public.workout_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  exercise_id text not null,
  exercise_name text not null,
  reps integer not null check (reps > 0),
  sets integer not null default 1 check (sets > 0),
  weight numeric,
  done_at timestamptz not null default now()
);
create index if not exists workout_logs_user_done_idx on public.workout_logs (user_id, done_at desc);

-- お気に入り（マイ種目表）
create table if not exists public.favorites (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  exercise_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, exercise_id)
);

alter table public.workout_logs enable row level security;
alter table public.favorites enable row level security;

drop policy if exists "own logs select" on public.workout_logs;
drop policy if exists "own logs insert" on public.workout_logs;
drop policy if exists "own logs update" on public.workout_logs;
drop policy if exists "own logs delete" on public.workout_logs;
create policy "own logs select" on public.workout_logs for select to authenticated using (user_id = auth.uid());
create policy "own logs insert" on public.workout_logs for insert to authenticated with check (user_id = auth.uid());
create policy "own logs update" on public.workout_logs for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own logs delete" on public.workout_logs for delete to authenticated using (user_id = auth.uid());

drop policy if exists "own favs select" on public.favorites;
drop policy if exists "own favs insert" on public.favorites;
drop policy if exists "own favs delete" on public.favorites;
create policy "own favs select" on public.favorites for select to authenticated using (user_id = auth.uid());
create policy "own favs insert" on public.favorites for insert to authenticated with check (user_id = auth.uid());
create policy "own favs delete" on public.favorites for delete to authenticated using (user_id = auth.uid());

grant select, insert, update, delete on public.workout_logs to authenticated;
grant select, insert, delete on public.favorites to authenticated;
