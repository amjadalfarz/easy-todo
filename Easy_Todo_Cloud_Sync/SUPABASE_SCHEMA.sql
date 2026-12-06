-- Run this entire script in Supabase Dashboard > SQL Editor.
create table if not exists public.easy_todo_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  tasks jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.easy_todo_data enable row level security;

drop policy if exists "Users can read their own Easy Todo data" on public.easy_todo_data;
create policy "Users can read their own Easy Todo data"
on public.easy_todo_data for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "Users can insert their own Easy Todo data" on public.easy_todo_data;
create policy "Users can insert their own Easy Todo data"
on public.easy_todo_data for insert
to authenticated
with check (auth.uid() = user_id);

drop policy if exists "Users can update their own Easy Todo data" on public.easy_todo_data;
create policy "Users can update their own Easy Todo data"
on public.easy_todo_data for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);
