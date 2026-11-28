# Benachrichtigungsverlauf: Zähler, Blättern und Filtern

Die Seite `/notifications` und die Glocke zeigten früher genau die zuletzt
geladenen 50 Meldungen; der Ungelesen-Zähler war die Zahl der ungelesenen Zeilen
in genau diesem Ausschnitt. Wer ältere Meldungen offen hatte, sah damit einen zu
kleinen Zähler, und alles jenseits der 50 Zeilen war über die Oberfläche nicht
erreichbar.

## Ungelesen-Zähler

`src/hooks/useNotifications.tsx` lädt den Zähler in einer eigenen Abfrage:

```ts
supabase
  .from('notifications')
  .select('id', { count: 'exact', head: true })
  .eq('user_id', user.id)
  .eq('tenant_id', tenantId)
  .eq('is_read', false);
```

`head: true` mit `count: 'exact'` überträgt keine Zeilen; die Datenbank zählt.
Der Wert hängt damit weder an der Seitengröße noch am gesetzten Filter und gilt
für das aktive Büro der angemeldeten Person – die Zeilenfilter `user_id` und
`tenant_id` entsprechen der RLS-Policy der Tabelle. Beim Laden, beim
Mandantenwechsel und nach einem Rollback einer fehlgeschlagenen Änderung wird
der Zähler neu gelesen; ein einzelnes Gelesen-Markieren oder Löschen zieht den
Wert lokal nach, weil die betroffene Zeile bekannt ist.

## Historie: Seiten und Filter in der Datenbank

Liste und Gesamtzahl kommen aus einer Abfrage mit `count: 'exact'` und
`.range(from, to)`; die Seitengröße ist `NOTIFICATION_PAGE_SIZE = 25`. Die reine
Rechnung (Seitenbereich, Seitenzahl, Suchausdruck) steht in
`src/features/notifications/historyQuery.ts` und ist ohne Datenbank prüfbar.

| Filter | Umsetzung |
|---|---|
| Status `alle` / `ungelesen` / `gelesen` | `is_read = false` bzw. `is_read = true` in der Abfrage |
| Suche | `or('title.ilike.%…%,message.ilike.%…%')` |
| Blättern | `.range((Seite - 1) * 25, Seite * 25 - 1)` |

Die Sucheingabe wird vor dem Filterausdruck entschärft: Kommas, Klammern,
Sternchen, Prozentzeichen und Backslashes werden zu Leerzeichen, mehrfache
Leerzeichen zusammengefasst. Ein leerer Begriff erzeugt keinen Filter. Ohne
Treffer bleibt es bei „Seite 1 von 1“.

Die Oberfläche zeigt unter der Liste „Seite X von Y · N Benachrichtigungen“ und
blättert mit Zurück/Weiter; die Knöpfe sind an den Rändern und während des
Ladens gesperrt. Die Suche wird 300 ms nach der letzten Eingabe ausgelöst, damit
nicht jede Taste eine Abfrage startet. Der Filter steht auch im
`aria-live`-Statustext.

## Grenzen

- Beides – Zähler und Liste – wird erst nach dem Auflösen des aktiven Mandanten
  geladen; ohne Mandant bleibt die Liste leer, statt Meldungen aus mehreren
  Büros zu mischen.
- Ein neuer Zählerstand nach fremden Änderungen kommt über den Realtime-Kanal,
  den 120-Sekunden-Rückfall und den Speicher-Event zwischen Tabs, nicht über
  eine dauerhafte Abfrageschleife.
- Der Selbsttest prüft nur die reine Rechnung des Blätterns und Filterns
  (Schritt `history-paging` im Szenario `notification-inbox`); Abfrageergebnis,
  Zählwert und Oberfläche prüft er nicht.
