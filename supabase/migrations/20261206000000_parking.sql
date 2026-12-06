-- Parking paid on the way to work: how much, which way (Maybank card or TNG), by whom, on which day.
-- Logged by hand for now; a Shortcuts route for Apple Pay taps can come later.

create table public.parking (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null default private.my_household_id() references public.households (id) on delete cascade,
  member uuid not null default auth.uid() references public.members (user_id) on delete cascade,
  day date not null default (now() at time zone 'Asia/Kuala_Lumpur')::date,
  amount numeric(7, 2) not null check (amount > 0 and amount <= 500),
  method text not null check (method in ('maybank', 'tng')),
  created_at timestamptz not null default now()
);
create index parking_household_day on public.parking (household_id, day);

alter table public.parking enable row level security;
revoke all on public.parking from anon;

-- Both of us see all of it; each logs and deletes only their own, for today or up to 30 days back. Never edited
-- (a wrong amount is deleted and logged again).
create policy "read household parking" on public.parking for select to authenticated
  using (household_id = (select private.my_household_id()));
create policy "log my own parking" on public.parking for insert to authenticated
  with check (
    household_id = (select private.my_household_id())
    and member = (select auth.uid())
    and day between (now() at time zone 'Asia/Kuala_Lumpur')::date - 30 and (now() at time zone 'Asia/Kuala_Lumpur')::date
  );
create policy "delete my own parking" on public.parking for delete to authenticated
  using (household_id = (select private.my_household_id()) and member = (select auth.uid()));
revoke update on public.parking from authenticated;

-- Realtime checks each subscriber against the select policy above before sending a change.
alter publication supabase_realtime add table public.parking;

notify pgrst, 'reload schema';
