-- PostgreSQL can only use added enum values after the adding transaction commits.
alter type public.app_role add value if not exists 'fraktionsgeschaeftsfuehrer';
alter type public.app_role add value if not exists 'parlamentarischer_berater';
alter type public.app_role add value if not exists 'fraktionsverwaltung';
alter type public.app_role add value if not exists 'fraktionsmitglied';
