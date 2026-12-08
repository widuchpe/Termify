-- Run in Supabase SQL Editor BEFORE shipping the updated application.
-- Uses existing UUID keys, salon working_hours (mon..sun), services.duration,
-- employees.services (empty = all services; otherwise service UUIDs or names).
begin;

alter table public.pending_bookings
  add column if not exists employee_id uuid references public.employees(id),
  add column if not exists service_id uuid references public.services(id),
  add column if not exists duration_minutes integer;
alter table public.appointments
  add column if not exists service_id uuid references public.services(id),
  add column if not exists duration_minutes integer;

-- Invalid duration configuration is not offered for online booking.
create or replace function public.booking_minutes(value text) returns integer
language sql immutable set search_path = public, pg_temp as $$
  select case when trim(value) ~ '^[0-9]+([[:space:]]*min)?$'
    then least(1440, substring(trim(value) from '^[0-9]+')::integer)
    else null end;
$$;

create or replace function public.booking_staff(p_salon uuid, p_service uuid)
returns table(id uuid, name text)
language sql stable security definer set search_path = public, pg_temp as $$
  select e.id, e.name::text from public.employees e
  join public.services s on s.id = p_service and s.salon_id = e.salon_id
  where e.salon_id = p_salon and e.active is not false
    and (coalesce(to_jsonb(e.services), '[]'::jsonb) = '[]'::jsonb
      or to_jsonb(e.services) ? s.id::text or to_jsonb(e.services) ? s.name::text)
  order by e.name, e.id;
$$;

-- Only availability and public staff names leave the server; no client records.
create or replace function public.booking_slots(p_salon uuid, p_service uuid, p_date date, p_employee uuid default null)
returns table(time text, employee_id uuid, starts_at timestamptz)
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  minutes integer;
  opening time;
  closing time;
begin
  if p_date < (now() at time zone 'Europe/Warsaw')::date
    or p_date > ((now() at time zone 'Europe/Warsaw') + interval '3 months')::date then return; end if;
  select public.booking_minutes(s.duration::text) into minutes
    from public.services s where s.id = p_service and s.salon_id = p_salon;
  if minutes is null or minutes < 1 then return; end if;
  select h.time_from::time, h.time_to::time into opening, closing
    from public.working_hours h where h.salon_id = p_salon and h.is_open
      and h.day = (array['sun','mon','tue','wed','thu','fri','sat'])[extract(dow from p_date)::integer + 1]
    limit 1;
  if opening is null or closing <= opening then return; end if;
  return query
    select to_char(t.start_time, 'HH24:MI'), e.id,
      t.start_time at time zone 'Europe/Warsaw'
    from generate_series(p_date + opening, p_date + closing - make_interval(mins => minutes), interval '15 minutes') t(start_time)
    cross join public.booking_staff(p_salon, p_service) e
    where (p_employee is null or e.id = p_employee)
      and t.start_time at time zone 'Europe/Warsaw' > now()
      and not exists (
        select 1 from public.appointments a where a.salon_id = p_salon
          and a.status::text not in ('cancelled','canceled','rejected')
          and (a.employee_id is null or a.employee_id = e.id)
          and a.date::date = p_date
          and tsrange(a.date::date + a.time::time,
            a.date::date + a.time::time + make_interval(mins => coalesce(a.duration_minutes,
              (select public.booking_minutes(s.duration::text) from public.services s where s.salon_id = p_salon and s.name = a.service limit 1), 60)), '[)')
            && tsrange(t.start_time, t.start_time + make_interval(mins => minutes), '[)')
      ) and not exists (
        select 1 from public.pending_bookings b where b.salon_id = p_salon
          and b.status::text in ('pending','awaiting_deposit','confirmed')
          and (b.employee_id is null or b.employee_id = e.id)
          and b.date::date = p_date
          and tsrange(b.date::date + b.time::time,
            b.date::date + b.time::time + make_interval(mins => coalesce(b.duration_minutes,
              (select public.booking_minutes(s.duration::text) from public.services s where s.salon_id = p_salon and s.name = b.service limit 1), 60)), '[)')
            && tsrange(t.start_time, t.start_time + make_interval(mins => minutes), '[)')
      )
    order by t.start_time, e.name, e.id;
end;
$$;

-- Every writer (including owner edits and older clients) takes the same lock.
-- Overlap checks use half-open ranges: a visit ending at 11 permits an 11 start.
create or replace function public.guard_staff_booking() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  occupied tsrange;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.salon_id::text, 0));
  if tg_op = 'UPDATE' and old.salon_id is distinct from new.salon_id then
    raise exception 'Nie można przenosić rezerwacji między salonami.';
  end if;
  if (tg_table_name = 'appointments' and new.status::text in ('cancelled','canceled','rejected'))
    or (tg_table_name = 'pending_bookings' and new.status::text not in ('pending','awaiting_deposit','confirmed')) then return new; end if;
  if new.employee_id is not null and not exists (
    select 1 from public.employees e where e.id = new.employee_id and e.salon_id = new.salon_id and e.active is not false
  ) then raise exception 'Pracownik nie jest dostępny w tym salonie.'; end if;
  if new.service_id is not null and not exists (
    select 1 from public.services s where s.id = new.service_id and s.salon_id = new.salon_id
  ) then raise exception 'Usługa nie należy do salonu.'; end if;
  if new.duration_minutes is null then
    select public.booking_minutes(s.duration::text) into new.duration_minutes from public.services s
      where s.salon_id = new.salon_id and s.name = new.service limit 1;
    new.duration_minutes := coalesce(new.duration_minutes, 60);
  end if;
  if new.duration_minutes < 1 or new.duration_minutes > 1440 then raise exception 'Nieprawidłowy czas usługi.'; end if;
  occupied := tsrange(new.date::date + new.time::time,
    new.date::date + new.time::time + make_interval(mins => new.duration_minutes), '[)');
  if exists (
    select 1 from public.appointments a where a.salon_id = new.salon_id
      and not (tg_table_name = 'appointments' and a.id = new.id)
      and a.status::text not in ('cancelled','canceled','rejected')
      and (new.employee_id is null or a.employee_id is null or a.employee_id = new.employee_id)
      and a.date::date = new.date::date
      and tsrange(a.date::date + a.time::time, a.date::date + a.time::time + make_interval(mins => coalesce(a.duration_minutes,
        (select public.booking_minutes(s.duration::text) from public.services s where s.salon_id = a.salon_id and s.name = a.service limit 1),60)), '[)') && occupied
  ) or exists (
    select 1 from public.pending_bookings b where b.salon_id = new.salon_id
      and not (tg_table_name = 'pending_bookings' and b.id = new.id)
      and b.status::text in ('pending','awaiting_deposit','confirmed')
      and (new.employee_id is null or b.employee_id is null or b.employee_id = new.employee_id)
      and b.date::date = new.date::date
      and tsrange(b.date::date + b.time::time, b.date::date + b.time::time + make_interval(mins => coalesce(b.duration_minutes,
        (select public.booking_minutes(s.duration::text) from public.services s where s.salon_id = b.salon_id and s.name = b.service limit 1),60)), '[)') && occupied
  ) then raise exception 'Ten termin został już zajęty. Wybierz inny.'; end if;
  return new;
end;
$$;
drop trigger if exists staff_booking_guard on public.appointments;
create trigger staff_booking_guard before insert or update of salon_id, employee_id, date, time, status, duration_minutes, service_id, service
  on public.appointments for each row execute function public.guard_staff_booking();
drop trigger if exists staff_booking_guard on public.pending_bookings;
create trigger staff_booking_guard before insert or update of salon_id, employee_id, date, time, status, duration_minutes, service_id, service
  on public.pending_bookings for each row execute function public.guard_staff_booking();

create or replace function public.create_staff_booking(
  p_salon uuid, p_service uuid, p_employee uuid, p_date date, p_time time,
  p_name text, p_phone text, p_status text, p_note text default '') returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  service_row public.services%rowtype;
  result_id uuid;
begin
  if auth.uid() is null then raise exception 'Zaloguj się, aby zarezerwować wizytę.'; end if;
  if p_status not in ('pending','awaiting_deposit') or p_status is null
    or length(trim(p_name)) not between 1 and 150 or p_name is null
    or p_phone is null or p_phone !~ '^\+[1-9][0-9]{7,14}$'
    or length(coalesce(p_note,'')) > 1000 or p_employee is null then raise exception 'Nieprawidłowe dane rezerwacji.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_salon::text, 0));
  if not exists (select 1 from public.booking_slots(p_salon, p_service, p_date, p_employee) s where s.time::time = p_time)
    then raise exception 'Termin jest już niedostępny. Wybierz inny.'; end if;
  select * into strict service_row from public.services where id = p_service and salon_id = p_salon;
  insert into public.pending_bookings(salon_id, service_id, employee_id, duration_minutes,
    client_name, client_phone, service, date, time, status, note)
    values(p_salon, p_service, p_employee, public.booking_minutes(service_row.duration::text),
      trim(p_name), p_phone, service_row.name, p_date, p_time, p_status, coalesce(p_note,'')) returning id into result_id;
  return jsonb_build_object('id', result_id, 'employee_id', p_employee);
end;
$$;

-- SECURITY INVOKER: existing owner RLS must allow update/insert. No elevated
-- function is provided for accepting somebody else's salon bookings.
create or replace function public.accept_staff_booking(p_booking uuid) returns jsonb
language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  booking public.pending_bookings%rowtype;
  client_ref uuid;
  appointment_ref uuid;
begin
  select * into booking from public.pending_bookings where id = p_booking;
  if not found or booking.employee_id is null then raise exception 'Nie znaleziono rezerwacji.'; end if;
  if auth.uid() is null or not exists (
    select 1 from public.salons s where s.id = booking.salon_id
      and lower(s.owner_email) = lower(auth.jwt()->>'email')
  ) then raise exception 'Tylko właściciel salonu może zaakceptować rezerwację.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(booking.salon_id::text, 0));
  update public.pending_bookings set status = 'accepted' where id = p_booking and status in ('pending','awaiting_deposit') returning * into booking;
  if not found then raise exception 'Rezerwacja została już obsłużona lub nie masz uprawnień.'; end if;
  select id into client_ref from public.clients where salon_id = booking.salon_id and phone = booking.client_phone limit 1;
  if client_ref is null then
    insert into public.clients(salon_id, name, phone) values(booking.salon_id, booking.client_name, booking.client_phone) returning id into client_ref;
  end if;
  insert into public.appointments(salon_id, client_id, employee_id, service_id, duration_minutes, service, date, time, status)
    values(booking.salon_id, client_ref, booking.employee_id, booking.service_id, booking.duration_minutes,
      booking.service, booking.date, booking.time, 'confirmed') returning id into appointment_ref;
  return jsonb_build_object('id', appointment_ref, 'employee_id', booking.employee_id);
end;
$$;

revoke all on function public.booking_minutes(text) from public;
revoke all on function public.guard_staff_booking() from public;
revoke all on function public.booking_staff(uuid,uuid) from public;
revoke all on function public.booking_slots(uuid,uuid,date,uuid) from public;
revoke all on function public.create_staff_booking(uuid,uuid,uuid,date,time,text,text,text,text) from public;
revoke all on function public.accept_staff_booking(uuid) from public;
grant execute on function public.booking_staff(uuid,uuid), public.booking_slots(uuid,uuid,date,uuid) to anon, authenticated;
grant execute on function public.create_staff_booking(uuid,uuid,uuid,date,time,text,text,text,text), public.accept_staff_booking(uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
