grant usage on schema public to authenticated;
grant select, insert, update, delete
  on public.habits, public.habit_completions, public.tasks
  to authenticated;
