drop policy if exists "support participants can read messages"
  on public.messages;

create policy "support participants can read messages"
  on public.messages
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.conversations c
      where c.id = messages.conversation_id
        and (
          c.customer_id = (select auth.uid())
          or exists (
            select 1
            from public.profiles p
            where p.id = (select auth.uid())
              and (
                p.role = 'agent'
                or (p.role = 'admin' and p.is_main_admin is true)
              )
          )
        )
    )
  );

drop policy if exists "customers and support staff can send messages"
  on public.messages;

create policy "customers and support staff can send messages"
  on public.messages
  for insert
  to authenticated
  with check (
    sender_id = (select auth.uid())
    and exists (
      select 1
      from public.conversations c
      where c.id = messages.conversation_id
        and (
          c.customer_id = (select auth.uid())
          or exists (
            select 1
            from public.profiles p
            where p.id = (select auth.uid())
              and (
                p.role = 'agent'
                or (p.role = 'admin' and p.is_main_admin is true)
              )
          )
        )
    )
  );
