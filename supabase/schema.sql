-- Trainingswoche: Tabellen, Zugriffsregeln, Verlauf. Einmal im SQL-Editor des Supabase-Projekts ausführen.
-- Jede Zeile gehört einem Konto. Ohne Login gibt es auf keine Tabelle Zugriff.

begin;

-- Einträge: Einheiten, Tageswerte, Haken, Verschiebungen. Gelöscht heißt deleted = true, damit auch Löschungen auf dem anderen Gerät ankommen.
create table public.entries (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind       text not null check (kind in ('sessions', 'days', 'checks', 'moves')),
  id         text not null check (char_length(id) between 1 and 80),
  data       jsonb not null default '{}' check (jsonb_typeof(data) = 'object' and octet_length(data::text) < 20000),
  deleted    boolean not null default false,
  version    integer not null default 1,
  changed_at timestamptz not null default now(),             -- wann auf dem Gerät eingetragen
  updated_at timestamptz not null default clock_timestamp(), -- wann hier gespeichert
  primary key (user_id, kind, id)
);
create index entries_sync on public.entries (user_id, updated_at);

-- Trainingsplan und persönliche Texte
create table public.documents (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 80),
  body       jsonb not null check (octet_length(body::text) < 2000000),
  version    integer not null default 1,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, name)
);

-- Verlauf: jede ersetzte oder verspätete Fassung. Schreiben kann nur die Datenbank selbst.
create table public.history (
  hid         bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  kind        text not null,
  id          text not null,
  data        jsonb not null,
  deleted     boolean not null default false,
  version     integer,
  changed_at  timestamptz,
  replaced_at timestamptz not null default clock_timestamp(),
  reason      text not null check (reason in ('replaced', 'late', 'removed'))
);
create index history_user on public.history (user_id, hid);

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- Es gilt die spätere Eingabe. Die andere Fassung geht in den Verlauf. Derselbe Stand noch einmal ändert nichts (Wiederholung nach Funkloch).
create function private.entries_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.changed_at := least(new.changed_at, now());
  if tg_op = 'INSERT' then
    new.version := 1; new.updated_at := clock_timestamp();
    return new;
  end if;
  if new.user_id <> old.user_id or new.kind <> old.kind or new.id <> old.id then
    raise exception 'Schlüssel eines Eintrags sind fest' using errcode = '42501';
  end if;
  if new.data = old.data and new.deleted = old.deleted then
    old.changed_at := greatest(old.changed_at, new.changed_at);
    return old;
  end if;
  if new.changed_at < old.changed_at then
    insert into public.history (user_id, kind, id, data, deleted, changed_at, reason)
    values (old.user_id, old.kind, old.id, new.data, new.deleted, new.changed_at, 'late');
    return old;
  end if;
  insert into public.history (user_id, kind, id, data, deleted, version, changed_at, reason)
  values (old.user_id, old.kind, old.id, old.data, old.deleted, old.version, old.changed_at, 'replaced');
  new.version := old.version + 1; new.updated_at := clock_timestamp();
  return new;
end $$;
create trigger entries_write before insert or update on public.entries
  for each row execute function private.entries_write();

create function private.documents_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.version := 1; new.updated_at := clock_timestamp();
    return new;
  end if;
  if new.user_id <> old.user_id or new.name <> old.name then
    raise exception 'Schlüssel eines Dokuments sind fest' using errcode = '42501';
  end if;
  if new.body = old.body then return old; end if;
  insert into public.history (user_id, kind, id, data, version, changed_at, reason)
  values (old.user_id, 'documents', old.name, old.body, old.version, old.updated_at, 'replaced');
  new.version := old.version + 1; new.updated_at := clock_timestamp();
  return new;
end $$;
create trigger documents_write before insert or update on public.documents
  for each row execute function private.documents_write();

-- Wird eine Zeile ganz entfernt, bleibt sie im Verlauf. Wird das Konto gelöscht, geht alles mit.
create function private.entries_removed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from auth.users u where u.id = old.user_id) then
    insert into public.history (user_id, kind, id, data, deleted, version, changed_at, reason)
    values (old.user_id, old.kind, old.id, old.data, old.deleted, old.version, old.changed_at, 'removed');
  end if;
  return old;
end $$;
create trigger entries_removed before delete on public.entries
  for each row execute function private.entries_removed();

create function private.documents_removed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from auth.users u where u.id = old.user_id) then
    insert into public.history (user_id, kind, id, data, version, changed_at, reason)
    values (old.user_id, 'documents', old.name, old.body, old.version, old.updated_at, 'removed');
  end if;
  return old;
end $$;
create trigger documents_removed before delete on public.documents
  for each row execute function private.documents_removed();

revoke all on all functions in schema private from public, anon, authenticated;

-- Row Level Security: nur eigene Zeilen
alter table public.entries   enable row level security;
alter table public.documents enable row level security;
alter table public.history   enable row level security;

create policy entries_select on public.entries for select to authenticated using ((select auth.uid()) = user_id);
create policy entries_insert on public.entries for insert to authenticated with check ((select auth.uid()) = user_id);
create policy entries_update on public.entries for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy entries_delete on public.entries for delete to authenticated using ((select auth.uid()) = user_id);

create policy documents_select on public.documents for select to authenticated using ((select auth.uid()) = user_id);
create policy documents_insert on public.documents for insert to authenticated with check ((select auth.uid()) = user_id);
create policy documents_update on public.documents for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy documents_delete on public.documents for delete to authenticated using ((select auth.uid()) = user_id);

create policy history_select on public.history for select to authenticated using ((select auth.uid()) = user_id);

-- Rechte: ohne Login gar nichts, mit Login nur das Nötige
revoke all on public.entries, public.documents, public.history from public, anon, authenticated;
grant select, insert, update, delete on public.entries, public.documents to authenticated;
grant select on public.history to authenticated;

commit;

-- Kontrolle: Es müssen drei Zeilen mit rls = true erscheinen, mit 4, 4 und 1 Regeln.
select c.relname as tabelle, c.relrowsecurity as rls, count(p.polname) as regeln
from pg_class c left join pg_policy p on p.polrelid = c.oid
where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
group by 1, 2 order by 1;
