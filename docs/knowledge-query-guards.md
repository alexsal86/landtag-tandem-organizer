# Abfrage-Guards für Wissens- und Gesetzes-Hooks

## Ziel

Wissens- und Gesetzes-Hooks starten keine Abfrage, wenn eine benötigte
Ressourcen-ID fehlt, leer ist oder nur aus Leerzeichen besteht. Ohne aktiven
Mandanten wird ebenfalls keine Abfrage ausgelöst.

## Zentrale Regeln

- `hasQueryId` in `src/features/knowledge/queryRoots.ts` prüft nicht-leere,
  getrimmte String-IDs. Bewusst keine strikte UUID-Prüfung, weil bestehende
  fachliche IDs und Testdaten wie `office-a` oder `act-1` zulässig bleiben.
- `useKnowledgeScope` liefert `tenantId` nur, wenn ein aktueller Mandant gesetzt
  und nicht ausdrücklich inaktiv (`is_active === false`) ist.
- `userId` wird nur bei einer gesetzten, nicht-leeren Benutzer-ID geliefert.
- Listen-, Zähler- und Suchabfragen ohne Ressourcen-ID hängen am aktiven Scope.
- Detail-, Norm-, Fassungs-, Notiz-, Kommentar-, Anhang-, Follow- und
  Verlaufsabfragen prüfen zusätzlich ihre jeweilige Ressourcen-ID.
- Schreibaktionen behalten ihre serverseitigen Prüfungen; der Client bricht
  bereits ohne aktiven Scope ab.

## Tests und Selbsttest

- `src/features/knowledge/queryRoots.test.ts` prüft die ID-Regel.
- Die betroffenen Hook-Tests prüfen, dass ohne aktiven Mandanten oder ohne
  gültige ID keine Supabase-Anfrage entsteht.
- Der Selbsttest `knowledge-lifecycle` enthält den Logikschritt
  `query-scope-guard`.

## Grenzen

- Die Prüfung ersetzt keine RLS- oder RPC-Berechtigungsprüfung. Der Server
  prüft Mandant, Rolle und Ziel weiterhin selbst.
- Mutationen werden nicht allein durch den Client-Guard abgesichert; ihre
  Eingaben und Berechtigungen bleiben serverseitig verbindlich.
- Komponenten mit eigenen, nicht über diese Hooks laufenden Abfragen werden
  nicht durch `useKnowledgeScope` erfasst; sie müssen ihren aktiven Mandanten
  selbst prüfen.
- Die zentrale Superadmin-Verwaltung (`legal-admin`) ist bewusst nicht an einen
  aktiven Mandanten gebunden, weil der Rechtsdatenbestand global ist. Dort
  werden weiterhin gesetzte Ressourcen-IDs geprüft, aber keine Mandantenzugehörigkeit
  verlangt.

## Verbleibender, unabhängiger Fehler

`npm run test:legal-security:db` scheitert weiterhin in
`scripts/test-legal-security-hardening.mjs:267`: Die Definer-Liste gibt mit
`Fassung 2015` eine Fassungsbezeichnung eines Entwurfs preis, erwartet wird
`null`. Der Fehler gehört zur serverseitigen Security-Hardening-Prüfung und
wurde durch die clientseitigen Abfrage-Guards nicht verändert.
