-- Quick Notes: Clients verlieren das direkte INSERT-Recht (Audit QN-14).
--
-- Neuanlagen laufen ausschließlich über die SECURITY-DEFINER-RPC
-- public.save_quick_note. Sie prüft Mandantenmitgliedschaft und Akteur,
-- schreibt die Quittung und vergibt die Notiz-ID, sodass Wiederholungen keine
-- zweite Zeile erzeugen. Ein direkter `insert into quick_notes` umging diese
-- Grenzen: Inhalt, Mandant und Eigentümer ließen sich am Schreibpfad vorbei
-- setzen, solange die RLS-Policies nur die eigene Zeile verlangten.
--
-- Die Update-Spaltenrechte (Papierkorb, Verknüpfungen, Metadaten) bleiben
-- unverändert; die RPCs und Trigger laufen als Eigentümer und sind von diesem
-- Entzug nicht betroffen.
revoke insert on table public.quick_notes from authenticated;
revoke insert on table public.quick_notes from anon;

comment on table public.quick_notes is
  'Neuanlagen nur über public.save_quick_note (Audit QN-14): Clients haben kein direktes INSERT-Recht; direkte Updates bleiben auf die gewährten Metadatenspalten beschränkt.';
