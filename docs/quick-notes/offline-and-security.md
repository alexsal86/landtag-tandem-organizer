# Quick Notes: storage, synchronization and tenant boundaries

Wachstum, Pagination, Aufbewahrung und Suche: [scaling.md](./scaling.md).

## Behavior

- TanStack Query shares a cache keyed by authenticated user and selected tenant.
  `list_quick_notes_page` returns the active own/shared notes and display metadata
  in 50-note keyset pages; “Mehr laden” appends the next page, and filter counters
  come from `count_quick_notes` (all active notes, not just the loaded pages).
  `list_quick_notes` stays unlimited for single-note reads in the editor and the
  conflict rebase, so no existing caller loses notes. Metadata actions
  optimistically patch one cached note and roll back that note on failure.
  Realtime reads only the changed note; sharing changes, reconnects and explicit
  external refreshes revalidate access and reload the pages already shown.
- Die Suche läuft serverseitig über alle berechtigt sichtbaren Notizen
  (`search_quick_notes`, deutscher Suchvektor mit GIN-Index) und paginiert über
  einen an den Suchbegriff gebundenen Keyset-Cursor. Der Client entprellt den
  Begriff, legt wartende Schreibvorgänge über die Treffer und ergänzt lokal
  angelegte Notizen auf der ersten Seite; ohne Verbindung oder bei einem
  Netzfehler durchsucht er den lokal gespeicherten Bestand samt Ausgangskorb.
  Papierkorb, Archiv und fremde Mandanten sind ausgeschlossen (Auftrag 23 /
  FG-1).
- Archiv und Papierkorb laden seit Auftrag 27 / QN-19 ebenfalls serverseitig in
  50er-Keyset-Seiten (`list_quick_notes_archive`, `list_quick_notes_trash`).
  Suche und Filter laufen in der Datenbank; beide Sichten zeigen weiterhin nur
  eigene Notizen des gewählten Mandanten. Die RPCs bleiben `security invoker`
  und ändern keine Policy.
- Creation, text edits and metadata changes (priority, colour, follow-up date,
  pinning, archiving, trash) commit to an IndexedDB outbox first and reach the
  server through `save_quick_note` or `update_quick_note`. They sync on connection
  recovery, while the app is open, and every 30 seconds. This does not promise
  background execution after the browser has closed. Splitting a note into its
  bullet points goes through the same outbox: one create per point, so it works
  offline, a retried write returns its receipt instead of a second note, and the
  derived title is truncated by grapheme cluster instead of `substring` (QN-07).
  If queueing fails part-way, the message names how many points were already
  stored locally.
- A local commit counts only after the IndexedDB transaction committed:
  `noteStorage.putWrite` rejects with `LocalWritesLockedError` while the sign-out
  write lock (R1c) is active instead of returning silently, and `queue` resolves
  only after that commit. The editor therefore keeps text and dialog when a save
  is refused, and it never clears a draft that was not durably queued. A save
  that races a sign-out ends either with a stored outbox entry or with that
  error, never as a silent success; after an account switch the previous
  account's repository cannot queue into the new account's scope.
- A queued metadata change carries its operation ID and base revision. A lost
  response is retried without a second revision; if the note moved on, the patch
  is reapplied once to the newer revision (metadata is field-scoped), while a text
  change stays a conflict for the person to decide.
- The sync status separates three cases: queued changes (normal, waiting for a
  connection), failed changes (retryable, with the server message) and real
  conflicts (only for text, with “keep my text as a new note”). Metadata failures
  can also be discarded.
- Each operation has a stable UUID and a database receipt. A transaction records
  the receipt with the write and version snapshot. Retries return the receipt;
  they cannot create duplicate notes or versions. Dependent offline edits are
  rebased only after acknowledgement, in the same IndexedDB transaction that
  removes the predecessor. Discarding an unsent write releases its successors in
  that same transaction: if the discarded write was a create, its text successor
  becomes a create of the same note (latest text, colour and pinning) instead of
  ending in a permanent error the UI cannot rescue. If that note nevertheless
  already exists on the server (lost response), the server rejects the duplicate
  create and the text stays in the local outbox. A successor keeps its own base
  revision and never inherits a newer one; with no base revision at all the
  server refuses the write as a conflict, so the local text stays available   as a rescue copy.
- Tabs share one IndexedDB outbox, and the outbox itself is the arbiter:
  predecessor selection, the conflict check and the insert happen in one
  transaction (`noteStorage.enqueue`), so two tabs editing the same note chain
  their writes instead of both hanging off the same predecessor. Discarding stays
  one transaction (`deleteWrite` releases every successor there), rescue creates
  the copy and removes the failed chain in one transaction and takes the newest
  local text, including a write another tab appended meanwhile, and
  acknowledgements are a single transaction (`completeWrite`). A concurrent
  discard therefore cannot leave an orphan behind, and a parallel tab cannot
  branch the chain. Synchronization keeps being serialized across tabs through
  Web Locks; the store serializes overlapping transactions itself. Chains left
  behind by older builds keep their branch: the second sibling is reported as a
  conflict and stays rescuable instead of overwriting the first one.
- Every existing-note write compares its base revision. Realtime changes do not
  silently advance an open editor's base. Only this device's acknowledged causal
  writes can advance that base. Conflicts retain the local text; “Meinen Text als
  neue Notiz sichern” queues a separate copy before removing failed operations.
- The editor autosaves after 1.2 seconds of inactivity. Enter inserts a paragraph;
  Ctrl/Cmd+Enter commits locally and closes the editor. Local drafts preserve the
  base revision across reloads. Legacy drafts without a revision can be rescued
  as a new note, rather than silently overwriting current server content.
- Ein Editor-Entwurf wird nur entwertet, wenn der Server die Löschung bestätigt
  (Papierkorb, endgültiges Löschen oder `deleted_at` in Echtzeit) oder den
  Zugriff ausdrücklich mit `42501` verweigert. Eine Notiz, die nur auf der
  geladenen Seite fehlt, ein Offline-Stand und ein Netzfehler löschen keinen
  Entwurf; auch Erfassungsentwürfe bleiben unberührt (QN-15).
- Eine erschöpfte Serverquote (`PT429`/`QUOTA_EXCEEDED`, siehe
  [scaling.md](./scaling.md) Stufe 1.6) ist kein Fehler des Vorgangs: Er bleibt
  wartend, die Meldung nennt eine Wartezeit, und der nächste Abgleich
  (30-Sekunden-Zeitgeber, Verbindungsaufbau oder manuelles Neuladen) überträgt
  ihn erneut. Eine Wiederholung mit vorhandener Quittung verbraucht kein
  Kontingent und liefert weiterhin die Quittung; ein Konflikt wird vor der Quote
  geprüft und bleibt `PT409` (QN-16).
- Bestehende Notizen dürfen vollständig geleert werden: Ein leerer Titel wird
  zu `NULL`, der leere Inhalt als `''` gespeichert, und der Autosave nach 1,2 s
  sowie der Speichern-Button übernehmen diesen Stand samt Versionszeile (QN-06).
  Neuanlagen bleiben davon getrennt und verlangen weiterhin Titel oder Inhalt –
  Schnellnotiz, Erfassung und „Als neue Notiz sichern“ lehnen einen vollständig
  leeren Text ab.
- Link metadata follows the same path: removing or adding a task, decision, case
  item or meeting link and the Jour-fixe flag are `repository.patch` writes through
  the outbox, so they work offline and are visible immediately. The success toast
  only appears after the local commit; a rejected or unknown note reports an error
  instead. Creating the task or case item itself stays the atomic server RPC
  `create_note_work`, which still refuses notes with unsent local changes (QN-08).
- Restoring an archived note is a normal metadata write again: it goes through
  `repository.patch` (outbox, revision compare, receipt), so it works offline and
  reports success only after the local commit. Restoring from the trash and
  changing the delete deadline stay narrow column updates, because
  `update_quick_note` only accepts notes that are not in the trash; both now filter
  by owner and tenant and require that a row was actually changed before a success
  message appears. Permanent deletion remains the atomic
  `purge_quick_note_with_links` RPC, which checks ownership and the trash state
  server-side (QN-08).
- Every quick-note write goes through one gateway,
  `src/features/quick-notes/gateway.ts`: text and metadata through the outbox,
  and the business RPCs (`create_note_work`, `delete_quick_note_with_links`,
  `purge_quick_note_with_links`) keep their server-side transaction and
  permission checks unchanged. Hooks and components no longer write to
  `quick_notes` themselves; an architecture test
  (`gateway.architecture.test.ts`) scans `src` and fails on direct write chains or
  write RPCs outside the gateway. Its explicit exceptions (deadline snooze/day-slip
  creation, meeting unlink and protocol result, self-test, demo data) carry a
  reason and must still be needed, so the list cannot rot silently (QN-11).
- New checklist nodes use Lexical CheckListPlugin and structured list HTML.
  Existing `[ ]` / `[x]` notes remain readable and are converted on editor import.
  Data attributes preserve list type across HTML sanitization.
- Notes unchanged for strictly more than 30 days are marked and can be archived
  directly, with undo. Future scheduled follow-ups and pending local writes are
  excluded from cleanup suggestions. Nothing is automatically archived.

## Datenschutz lokal gespeicherter Notizen (verbindlich)

Notizinhalte liegen als Offline-Kopie in IndexedDB (`landtagsos-quick-notes`,
Scopes `userId:tenantId`) und als Editor-Entwurf in localStorage
(`quick-note-draft:userId:tenantId:scope`). Die Trennung nach Benutzer und
Mandant ist eine Zugriffsgrenze, **keine** Verschlüsselung: wer das Browserprofil
lesen kann, kann die Inhalte lesen. Deshalb gelten die folgenden Regeln; sie sind
in `src/features/quick-notes/localRetention.ts` und `localCleanup.ts` umgesetzt
und im Selbsttest `quick-note-lifecycle` als Logikschritte geprüft.

### R1 – Bereinigung bei Abmeldung

Die Abmeldung löscht die lokale Kopie des abgemeldeten Benutzers: alle
Offline-Snapshots und wartenden Schreibvorgänge seiner Scopes, alle seine
Entwürfe sowie die in R5 genannten Bestände (Matrix-Zugang, Tageszettel,
Suchverlauf, Ton, Selbsttest-Berichte) – über alle Arbeitsbereiche, aber nie die
eines anderen Benutzers im selben Browser. Nicht übertragene Schreibvorgänge werden vorher gezählt; ist die
Warteschlange nicht leer, verlangt die Oberfläche eine ausdrückliche Bestätigung
(„Trotzdem abmelden“), damit kein offline erfasster Text unbemerkt verschwindet.
Derselbe Hinweis erscheint, solange der Matrix-Wiederherstellungsschlüssel auf dem
Gerät liegt (`matrix_recovery_key:<matrixId>`) und **keine zweite Kopie bestätigt**
ist (`matrix_recovery_key_confirmed:<matrixId>`): Er und der Matrix-Schlüsselspeicher
werden bei der Abmeldung gelöscht; ohne eine zweite Kopie des Schlüssels bleiben
verschlüsselte Nachrichten danach unwiederbringlich gesperrt. Wer die Kopie
bestätigt hat, wird beim Abmelden nicht mehr gewarnt. Ungesendete
Tageszettel nennt der Hinweis ebenfalls: Die Kopie hält die betroffenen Tage
(`dirtyDays`) und noch nicht übertragene Einstellungen, die mit ihr verschwinden.
Ohne Rückfrage
läuft die Abmeldung nur, wenn weder wartende Notiz- oder Tageszetteländerungen
noch ein unbestätigter Schlüssel vorhanden sind. Desktop- und Mobilnavigation
teilen dieselbe Regel (`useSignOutGuard`), damit kein Abmeldeweg die Warnung
überspringt.
Ein `SIGNED_OUT`-Ereignis ohne diesen Weg (z. B. abgelaufene Sitzung) räumt
nichts ab; die Daten verfallen dann über R3 oder über „Lokale Kopie löschen“.

### R1a – Wiederherstellungsschlüssel einmal anzeigen

Der Matrix-Wiederherstellungsschlüssel entsteht nicht mehr still im Hintergrund.
Fehlt für das Konto ein Schlüssel und ist der Secret Storage noch nicht
eingerichtet, fragt `MatrixRecoveryKeyDialog` beim Verbinden: zufälligen Schlüssel
erzeugen oder aus einer Passphrase ableiten (mindestens 12 Zeichen). Danach wird
der Schlüssel **genau einmal** angezeigt – mit Kopierfunktion und der Aufforderung
„Ich habe eine Kopie“. Erst diese Bestätigung schreibt
`matrix_recovery_key_confirmed:<matrixId>` und beendet die Warnung aus R1;
„Später“ lässt den Schlüssel unbestätigt, und die nächste Verbindung fragt erneut.

Ist der Secret Storage bereits eingerichtet (etwa von einem anderen Gerät), wird
nichts erzeugt: Der Schlüssel wird wie bisher im Matrix-Formular eingetragen. Wer
ihn dort speichert, hat ihn zur Hand – das zählt ebenfalls als bestätigte Kopie.

**Die Bestätigung ist seit dem Sicherheitsfix technisch belegt.**
`src/features/privacy/matrixBackupVerification.ts` prüft nach dem Einrichten und
erneut beim Bestätigen:

- Secret Storage ist bereit und hat einen Standardschlüssel.
- Rücklesetest: `secretStorageKeyValidityMap` bestätigt, dass die gespeicherten
  Geheimnisse `m.cross_signing.master` und `m.megolm_backup.v1` sich mit genau
  diesem Wiederherstellungsschlüssel entschlüsseln lassen.
- Es gibt eine aktive Schlüsselsicherung, sie ist von einem vertrauenswürdigen
  Gerät signiert (`trusted`) und der lokale Schlüssel passt dazu
  (`matchesDecryptionKey`).

Scheitert einer dieser Punkte, zeigt der Dialog die Gründe, bietet „Erneut
prüfen“ an und lässt „Ich habe eine Kopie“ nicht zu. Fehler beim Einrichten von
Secret Storage, Cross-Signing oder Key Backup werden damit nicht mehr nur
protokolliert. `confirmRecoveryKeyBackup` prüft vor dem Schreiben von
`matrix_recovery_key_confirmed:<matrixId>` noch einmal gegen den aktuellen
Serverstand; erst dann endet die Warnung aus R1. Die Bestätigung wird mit den
Matrix-Geheimnissen gelöscht (R5), damit ein später neu erzeugter Schlüssel nicht
als bestätigt gilt.

### R1b – Reihenfolge beim Abmelden

Die Abmeldung folgt einer festen Reihenfolge (`src/features/privacy/signOutSequence.ts`):

1. **Begrenzt synchronisieren.** Wartende Notizänderungen und Tageszettel werden
   übertragen, bevor etwas gelöscht wird. Notizen melden ihren Flush aus
   `useQuickNotesData`, Tageszettel aus `useDaySlipPersistence`; die Abmeldung
   kennt sie über `registerLocalFlush` (`src/features/privacy/localSync.ts`).
   Jeder Flush hat ein Budget (Standard 4 s) und ein eigenes **AbortSignal**
   (R1i). Läuft das Budget ab, wird der Lauf abgebrochen – das Signal reicht bis
   in die Supabase-Anfrage –, statt nur das Warten zu beenden. Vor jedem
   weiteren Schreibvorgang prüft die Synchronisation Abbruch, Schreibsperre und
   aktuelles Konto. Ein hängender Server oder ein blockierter Speicher bricht
   die Abmeldung nicht ab: Der Hinweis nennt dann, dass nicht alles übertragen
   werden konnte.
2. **Verbleibenden Verlust zählen und warnen.** Erst nach dem Sync wird gezählt –
   erfolgreich Übertragenes löst keine Warnung mehr aus. Der Hinweis nennt den
   Matrix-Schlüssel ohne bestätigte Kopie (R1/R1a), wartende Notiz- und
   Tageszetteländerungen und **Entwürfe** (`quick-note-draft:`,
   `office-feedback-draft:`, `election-editor-drafts:`).
3. **Trennen, löschen, prüfen, abmelden.** Nach der Bestätigung trennt die
   Abmeldung Matrix ausdrücklich (`crypto.stop()` + `stopClient()`, awaited),
   löscht die lokalen Bestände und prüft das Ergebnis: kein geplanter Schlüssel
   darf übrig bleiben, kein Notiz-Entwurf dieses Kontos, und der Matrix-Speicher
   muss bestätigt gelöscht sein. Die Sitzung wird **in jedem Fall** beendet –
   auch wenn Trennen oder Löschen fehlschlägt; Probleme landen in der Prüfung,
   nicht in einer abgebrochenen Abmeldung.
4. **Reste melden und erneut bereinigen.** Bleibt etwas liegen, sagt die
   Oberfläche es dem Nutzer: `signOutCleanupReport` hält fest, welche Schlüssel
   verschwinden sollten, welche noch da sind und welche Probleme der Lauf
   gemeldet hat. `SignOutCleanupNotice` (über `AppProviders` eingebunden, lebt
   oberhalb der Anmeldung) zeigt die Meldung auch nach dem Ende der Sitzung mit
   den betroffenen Schlüsseln und dem Hinweis, bei wiederholtem Fehlschlag die
   Browserdaten der Seite zu löschen. Der Bericht speichert jeden
   fehlgeschlagenen Teilschritt getrennt – lokale Daten, Matrix,
   Push-Zustellung, Arbeitsspeicher und Sitzungszeile –, statt alle Meldungen
   zu einem Textblock zu verschmelzen. „Erneut bereinigen“ führt genau die
   offenen Schritte erneut aus (lokale Löschung gegen denselben Plan,
   Matrix-Trennung, Push-Freigabe, Arbeitsspeicher-Reset und – solange der
   Token noch gültig ist – die Sitzungszeile) und ersetzt nur deren Ergebnis.
   Ein erfolgreicher lokaler Lauf lässt einen Push- oder Arbeitsspeicher-Fehler
   ausdrücklich stehen; der Bericht zählt die Versuche und wird erst
   `resolved`, wenn keine Reste und keine offenen Schritte mehr vorhanden sind.
   Das Debug-Log bleibt zusätzlich erhalten.

Geprüft wird das ohne Browser im Selbsttest-Schritt `signout-sequence`
(Reihenfolge, Budget, „Sitzung endet immer“, Restbestände) und in
`src/features/privacy/signOutSequence.test.ts`; die Meldung samt Wiederholung im
Schritt `signout-cleanup-notice` und in
`src/features/privacy/sign-out-cleanup-report.test.ts`.

### R1c – Mehrere Tabs

Ein Browserprofil hat oft mehrere Tabs. Löscht einer davon die lokalen Bestände,
darf kein anderer Tab weiter schreiben oder Matrix offen halten. Deshalb gibt es
einen **eigenen** BroadcastChannel `landtagsos:signout` (nicht den Notiz-Kanal):

- **Anwesenheit.** Jeder Tab meldet sich beim Start, alle 6 s und beim
  Sichtbarwerden (`signout-hello`). Tabs ohne Meldung seit 12 s gelten als weg.
- **Kontozuordnung und Bindung.** Jeder empfangende Tab prüft zuerst
  `foreignSignOutDecision`: Betrifft die Abmeldung sein eigenes Konto? Ist dort
  niemand angemeldet oder ein anderes Konto, bleibt alles unangetastet – keine
  Sperre, kein Trennen, keine Sitzungsbeendigung; der Tab bestätigt `skipped`.
  Sonst würde die Abmeldung des einen Kontos ein fremdes Konto im selben
  Browserprofil lahmlegen. Dieselbe Prüfung läuft ausdrücklich am Kanalrand
  (`isOwnAccount`), **bevor** der Ablauf startet.
- **Konto, Sitzung und Vorgang.** Jede Abmeldemeldung trägt `userId`, `sessionId`
  (die Supabase-Sitzung des Absenders, sonst `null`) und `operationId`
  (eindeutig je Abmeldeprozess). `signOutMessage` verwirft Meldungen ohne
  Vorgangskennung, ohne Sitzungsfeld oder mit unbekanntem Typ. Bestätigungen
  zählen nur für genau diesen Vorgang und dieses Konto; der Kanal führt jede
  Vorgangskennung höchstens einmal aus, sodass eine wiederholte oder verspätete
  Meldung keine zweite Bereinigung auslöst. Der Merker leitet seine Kennung
  stabil aus Konto und Zeitpunkt ab (`marker:<userId>:<at>`). Sind die Sitzung
  des Absenders und die eigene bekannt und verschieden, gehört die Abmeldung zu
  einer anderen Anmeldung desselben Kontos und wird nicht übernommen
  (`different-session`); unbekannte Sitzungen blockieren nicht. Grenze: Der
  Kanal ist same-origin und signiert nichts – ein bereits kompromittierter Tab
  desselben Browserprofils könnte Meldungen fälschen, hätte lokal aber ohnehin
  vollen Zugriff.
- **Ein verantwortlicher Tab.** Der abmeldende Tab schreibt zuerst den Merker
  (unten), sperrt seine eigenen Schreiber und meldet `signout-begin`. Die
  anderen Tabs prüfen Konto und Sitzung und rufen `prepareForeignSignOut`:
  Sie setzen **nur** die Schreibsperre (synchron, vor jedem `await`) und
  bestätigen mit `locked`. Sie trennen kein Matrix, räumen nichts und beenden
  die gemeinsame Sitzung nicht. Genau das war der Fehler: Mehrere Tabs löschten
  und beendeten dieselbe Sitzung, während der abmeldende Tab noch mitten in
  seiner Bereinigung steckte.
- **Ergebnis übernehmen.** Nach der Sperrbestätigung wartet jeder andere Tab
  begrenzt (30 s) auf `signout-result`. Der verantwortliche Tab trennt Matrix,
  räumt die Bestände und beendet die Sitzung allein; danach sendet er `ok`
  (Sitzung beendet) oder `failed`. `ok` beendet im wartenden Tab nur die lokale
  Sitzung/den Arbeitsspeicher ohne zweiten Aufräumlauf (`adoptCoordinatedSignOut`);
  `failed` gibt seine Sperre wieder frei, ohne die Sitzung anzutasten. Bleibt
  das Ergebnis aus, prüft der Tab nach der Frist, ob die Sitzung noch lebt:
  lebt sie, gibt er die Sperre frei; ist sie weg, übernimmt er das Ergebnis.
  Der abmeldende Tab wartet höchstens 700 ms auf die Sperrbestätigungen, fährt
  auch bei stummen Tabs fort und protokolliert fehlgeschlagene Tabs getrennt,
  statt sie als bestätigt zu zählen
  (`src/features/privacy/signOutCoordination.ts`).
- **Ohne BroadcastChannel.** Der abmeldende Tab setzt Merker **und** eigene
  Schreibsperre selbst. Jeder andere Tab hört auf das `storage`-Ereignis von
  `local_data_signout:<userId>`, prüft das Konto und sperrt seine Schreiber; er
  beendet die Sitzung nicht selbst. Das Ende der gemeinsamen Sitzung erreicht
  ihn über Supabase (`SIGNED_OUT`), ohne zweiten Aufräumlauf. Es gibt dann
  keine Sperrbestätigung und kein Ergebnis über den Kanal; bleibt die Sperre
  ohne Sitzungsende, gibt er sie nach der Frist wieder frei
  (`src/features/privacy/signOutChannel.ts`). Mit Kanal wird der Merker nicht
  zusätzlich ausgewertet, damit dieselbe Abmeldung nicht zweimal sperrt.
- **Sperrflag.** `src/features/privacy/localWriteLock.ts` hält die Sperre im
  Modul und zusätzlich in `sessionStorage` (`local_write_lock:<userId>`, pro Tab,
  kein Geheimnis). Sie überlebt ein Neuladen mitten in der Abmeldung und wird
  durch eine echte neue Anmeldung (`SIGNED_IN`) aufgehoben oder wenn die
  Abmeldung nach der Bestätigung scheitert: Dann lebt die Sitzung weiter, und
  der Tab gibt Sperre und Merker sofort wieder frei
  (`shouldReleaseLocalWritesAfterSignOut`) – sonst würde er still keine
  Entwürfe und Tageszettel mehr speichern. Ein unbekannter Ausgang bleibt
  gesperrt, weil bereits gelöscht worden sein könnte. Ein Schreibversuch in den
  Ausgangskorb der Notizen wird in dieser Zeit abgelehnt (`LocalWritesLockedError`)
  statt still verworfen: `queue` löst erst nach bestätigtem IndexedDB-Commit auf,
  und der Editor behält Entwurf und Dialog, wenn der Vorgang nicht durabel
  gespeichert wurde (Audit QN-24). Geprüft wird sie
  in den zentralen Schreibern: `safeSetItem`/`safeStringify`, Offline-Kopien und
  Ausgangskorb der Notizen, Tageszettel-Cache, Notiz-, Büro-Feedback- und
  Wahlkreis-Entwürfe, eigener Benachrichtigungston und die Matrix-Zuordnung samt
  Schlüsselbestätigung. Zähler-Marker (Benachrichtigungen, Navigation) sind
  bewusst nicht gesperrt; sie sind unowned und werden bei der Nachbereinigung
  ohnehin entfernt.
- **Nachbereinigung.** Der Merker `local_data_signout:<userId>` (nicht
  geheim, bleibt absichtlich liegen) hält die Abmeldung fest. Ein Tab, der das
  Ereignis verpasst hat (Suspended, bfcache, älterer Tab), liest ihn bei
  `visibilitychange`, `focus` und `pageshow`: Wurde er seit dem Start dieser
  Sitzung gesetzt, sperrt er seine Schreiber und prüft, ob die gemeinsame
  Sitzung schon weg ist. Ist sie weg, übernimmt er das Ergebnis; lebt sie noch,
  gibt er die Sperre nach der Ergebnis-Frist wieder frei. Er beendet die
  Sitzung nie selbst – das bleibt beim verantwortlichen Tab. Eine Zeitgrenze
  für den Merker gibt es nicht mehr; ein späterer Sitzungsstart macht einen
  alten Merker von selbst unwirksam.
- **Dauerhafte Warteschlange.** Ein Merker erreicht nur offene Tabs mit
  bekanntem Konto. Deshalb steht jede ausstehende Bereinigung zusätzlich in
  `local_data_cleanup_pending` (`pendingCleanup.ts`): Konto-ID, Zeitpunkt,
  Grund (`signout`/`session-ended`), Versuche und die letzten Problemtexte –
  keine Inhalte, höchstens zehn Einträge, bewusst ohne Kontozuordnung, damit
  die Löschung sie stehen lässt. Eingetragen wird sie synchron zu Beginn der
  Abmeldung und vor jedem `await` eines Sitzungsendes. `PendingCleanupRunner`
  arbeitet sie nach dem Anwendungsstart genau einmal ab, sobald die Anmeldung
  geklärt ist, und braucht dafür **keine** Sitzung: Löschen, gegen den Plan
  prüfen, erst bei sauberem Ergebnis austragen; sonst Versuch und Probleme
  festhalten und beim nächsten Start erneut versuchen. Das gerade angemeldete
  Konto wird übersprungen (seine Bestände gehören zur laufenden Sitzung), und
  der geräteweite Matrix-Schlüsselspeicher wird nur ohne Anmeldung gelöscht –
  sonst könnte er zu einer anderen Person im selben Browserprofil gehören.
- **Sitzungsbindung bei schnellem Kontowechsel.** Die Bereinigung läuft
  asynchron, eine Anmeldung kann unmittelbar danach beginnen. Deshalb hält
  `cleanupSessionBinding` die aktive Sitzung als Konto plus Sitzungskennung
  (aus dem Token, nur im Arbeitsspeicher). Jeder Lauf nimmt eine Lease auf:
  Sie bleibt gültig, solange keine Sitzung aktiv ist oder noch die erwartete
  Sitzung läuft, und wird ungültig, sobald eine andere Sitzung – auch dieselbe
  Person in einer neuen Sitzung – aktiv wird. Vor jedem weiteren Schritt wird
  sie geprüft: lokale Löschung, geräteweiter Matrix-Speicher, Push-Freigabe,
  Arbeitsspeicher-Reset, Sitzungszeilen-Löschung und das Beenden der Sitzung
  brechen dann ab. Insbesondere meldet der alte Ablauf keine neue Sitzung ab,
  leert nicht deren Query-Cache und deaktiviert nicht deren Push-Ziele. Der
  Auftrag bleibt in `local_data_cleanup_pending` und läuft beim nächsten Start
  ohne Anmeldung weiter; der Hintergrundläufer löscht den geräteweiten
  Matrix-Speicher nur, solange immer noch niemand angemeldet ist. Die Lease
  gilt auch für „Erneut bereinigen“: eine inzwischen aktive neue Sitzung lässt
  die Wiederholung mit einer Meldung abbrechen, statt deren Zustand zu ändern.

Grenzen: Ohne BroadcastChannel (ältere Browser, eingebettete Ansichten) gibt es
keine Sperrbestätigungen und kein Ergebnis über den Kanal; dann tragen Merker
und `storage`-Ereignis die Abmeldung in die anderen Tabs, die nur sperren. Das
Ende der gemeinsamen Sitzung erreicht sie über Supabase (`SIGNED_OUT`), ohne
einen zweiten Aufräumlauf; bleibt die Sperre ohne Sitzungsende, fällt sie nach
der Frist. Ein `storage`-Ereignis kommt nur in anderen Tabs desselben Browserprofils an,
nicht in einem Tab, der gerade eingefroren ist – den erreicht der Merker beim
nächsten Sichtbarwerden; startet der Browser erst Tage später wieder, trägt die
Warteschlange die Bereinigung. Ein
abgestürzter Tab kann nicht bestätigen – die Abmeldung wartet nur das Zeitlimit.
Ohne Sitzung lässt sich ein Push-Abo nicht mehr serverseitig freigeben; die
Warteschlange führt diesen Schritt nicht nach, weil sie ihn nicht autorisieren
kann.
Eine Sperre in einem Tab, der nie wieder aktiv wird, bleibt bis zum Schließen
des Tabs bestehen; das ist gewollt, weil dieser Tab nichts mehr schreiben darf.
Ein Abmelde-Ereignis wird nicht zurückgenommen: Haben andere Tabs bereits
gesperrt, bleibt ihre Sperre bis zu ihrer nächsten echten Anmeldung bestehen,
auch wenn die Abmeldung danach scheitert; nur der abmeldende Tab gibt sie
selbst frei.
Die Regeln sind im Selbsttest-Schritt `multi-tab-signout` und in
`src/features/privacy/signOutCoordination.test.ts` geprüft (Kontozuordnung,
Reihenfolge, Fehlersammlung, Merker-Übersetzung, Sperre ohne Kanal); der echte
Kanal-Handshake und das `storage`-Ereignis zwischen zwei Tabs sind nicht
automatisiert geprüft. Die Sitzungsbindung prüfen der Logikschritt
`cleanup-session-binding` und `src/features/privacy/cleanupSessionBinding.test.ts`;
ein echter schneller Kontowechsel im Browser ist nicht automatisiert geprüft.

### R1d – Sitzung endet ohne Abmeldung

Ein `SIGNED_OUT` kommt nicht nur nach „Abmelden“: Das Zugriffstoken kann
abgelaufen sein und die Erneuerung fehlschlagen, eine Administratorin kann die
Sitzung widerrufen, oder ein anderes Gerät hat sie beendet. Für diesen Fall gilt
derselbe Aufräumablauf wie nach einer bestätigten Abmeldung – nur ohne
Sitzungsbeendigung, weil die Sitzung schon weg ist
(`src/features/privacy/sessionEndCleanup.ts`):

- **Wann aufgeräumt wird.** `planSessionEndCleanup` räumt auf, wenn eine
  Sitzung endet und weder die reguläre Abmeldung läuft noch für dasselbe Konto
  gerade schon aufgeräumt wurde (30 s). Abgelaufen heißt: `expires_at` (Sekunden,
  Supabase-Format) liegt hinter jetzt; sonst gilt die Sitzung als anderweitig
  beendet oder widerrufen. Beides löst denselben Lauf aus – auch ohne bekannten
  Ablaufzeitpunkt.
- **Ablauf.** `runSessionEndCleanup` setzt zuerst den Merker (damit die anderen
  Tabs dieselbe Abmeldung übernehmen) und die Schreibsperre – beides synchron
  vor jedem `await` –, trennt dann Matrix, löscht die lokalen Bestände dieses
  Kontos und prüft sie gegen den Löschplan. Der Arbeitsbereichsschlüssel
  (`currentTenantId`, `currentTenantId_<userId>`) fällt mit weg. Fehler werden
  gesammelt: Ein fehlgeschlagenes Trennen verhindert das Löschen nicht.
- **Ungesendete Änderungen bei erzwungenem Ende.** Ohne eigene Abmeldung
  gibt es weder einen begrenzten Sync noch eine Bestätigung vorher; die
  Anmeldedaten, die einen Upload autorisieren würden, sind bereits weg. Deshalb
  gilt eine ausdrückliche Richtlinie (`src/features/privacy/forcedSignOutPolicy.ts`):
  **kein Übertragungsversuch** (`uploadAttempts: 0`), **sofortiges Löschen**
  statt Warten auf die Fristen (Offline-Kopie 14 Tage, Entwurf 30 Tage gelten nur
  für angemeldete Sitzungen), und der Verlust wird **gezählt und benannt**.
  Gezählt wird nach der Schreibsperre und **vor** dem Löschen
  (`countPending`: wartende Notiz-Schreibvorgänge, Tageszettel-Tage und
  -Einstellungen, Entwürfe aus Notizen/Büro-Feedback/Wahlkreis-Editor, Matrix-
  Schlüssel ohne bestätigte zweite Kopie). Scheitert die Zählung, läuft die
  Bereinigung weiter; es fehlt dann nur die Verlustmeldung.
- **Reste und Verluste werden gemeldet.** Bleibt etwas liegen, erscheint die
  Meldung mit „Erneut bereinigen“ wie nach einer Abmeldung. Hat ein
  Sitzungsende ungesendete Änderungen verworfen, zeigt dieselbe Meldung den
  Grund (abgelaufen oder anderweitig beendet) und was verloren ist – ohne
  Wiederholungsknopf, denn ohne Sitzung gibt es nichts nachzuholen
  (`cleanupNoticeKind` liefert `leftover`, `session-ended` oder `completed`).
  Das Debug-Log bleibt zusätzlich.
- **Kein zweiter Lauf, idempotent.** `useAuth` merkt sich den laufenden
  regulären Abmeldevorgang (`deliberateSignOut`), damit dessen `SIGNED_OUT`
  nicht doppelt aufräumt, und notiert ein abgeschlossenes Aufräumen pro Konto,
  damit ein spät eintreffendes Ereignis oder die Sitzungsbeendigung aus dem
  Mehr-Tab-Ablauf keinen zweiten Lauf startet. Der Lauf selbst ist wiederholbar:
  Der Löschplan wird aus den vorhandenen Schlüsseln abgeleitet, jeder Schritt
  ist idempotent, und ein zweiter Lauf auf demselben Stand findet nichts mehr
  und verwirft nichts erneut (die Zählung liefert dann Nullen).

Geprüft im Selbsttest-Schritt `session-end-cleanup` (Regeln, Reihenfolge,
Zählung vor dem Löschen, kein Upload ohne Sitzung, idempotente Richtlinie) und
in `src/features/privacy/sessionEndCleanup.test.ts` sowie
`src/features/privacy/forcedSignOutPolicy.test.ts` (Zählung, Fristen,
Schlüsselhinweis, Meldung). Nicht geprüft: ein echtes abgelaufenes Token oder
eine serverseitig widerrufene Sitzung im Browser – der Auslöser ist ein
Supabase-Ereignis, das kein automatisierter Test erzeugt; ebenso ungeprüft ist,
ob die Meldung im Browser nach dem Sitzungsende tatsächlich erscheint.

### R1e – Sitzungen je Anmeldung, nicht je User-Agent

`user_sessions` führte als Gerätekennung nur `navigator.userAgent`. Zwei Rechner
mit derselben Browser- und Systemversion haben denselben User-Agent: Ihre
Sitzungen landeten in einer Zeile, und das Abmelden löschte mit
`.eq("device_info", navigator.userAgent)` auch den Eintrag des anderen Rechners.
Zusätzlich setzte jede neue Anmeldung **alle** Zeilen des Kontos auf
`is_current = false` – ein angemeldetes Gerät verlor seine Markierung.

Deshalb (`src/features/privacy/sessionIdentity.ts`,
`supabase/legacy/migrations/20261129160000_user_sessions_session_identity.sql`):

- **Schlüssel ist die Supabase-Sitzung.** `session_id` kommt aus dem
  Zugriffstoken (Claim `session_id`, bei neueren Token `sid`); eindeutig ist
  `(user_id, session_id)`. Zwei Anmeldungen desselben Browsers sind damit
  ebenfalls zwei Zeilen. Ohne Sitzungskennung wird **keine** Zeile angelegt:
  Eine Zeile ohne sie ließe sich beim Abmelden nicht gezielt treffen.
- **Geräte-Identifier nur zur Wiedererkennung.** `device_id` ist eine zufällige
  Kennung je Browserprofil (`device_id` in `localStorage`, im Register als
  `keep` geführt). Sie bleibt nach der Abmeldung erhalten, enthält keine
  personenbezogenen Daten und dient nur dazu, ältere Zeilen **dieses** Browsers
  auf „nicht aktuell“ zu setzen oder ohne Sitzungskennung gezielt diesen
  Browser zu treffen. Der User-Agent bleibt reine Anzeige.
- **`is_current` gilt nur für die laufende Sitzung.** Beim Anmelden und beim
  Wiederherstellen wird die eigene Zeile per Upsert gesichert; auf „nicht
  aktuell“ gesetzt werden nur ältere Zeilen desselben `device_id`, nie die
  anderer Geräte.
- **Abmelden löscht genau eine Zeile – erst nach dem Ende.** `planSessionRemoval`
  wählt die eigene `session_id`; nur ohne Sitzungskennung greift ersatzweise
  `device_id`, sonst wird nichts gelöscht. Gelöscht wird **erst nach**
  bestätigtem `supabase.auth.signOut({ scope: "local" })` mit dem noch bis
  `exp` gültigen Access-Token (`removeSessionRowAfterSignOut`). Scheitert die
  Abmeldung, bleibt die Zeile in der Geräteübersicht. Scheitert nur der DELETE
  nach dem Ende, bleibt sie stehen und erscheint im Abmeldebericht; die
  30-Tage-Bereinigung der Sitzungsliste entfernt sie später.
  `global-logout` leert weiterhin bewusst das ganze
  Konto (serverseitiger Widerruf). Danach führt die Oberfläche sofort die
  eigene Abmeldung aus (`runGlobalSignOut` → `useSignOutGuard` → `signOut`),
  statt nur die Sitzungsliste neu zu laden; dieses Gerät benutzt den Token also
  nicht weiter. Scheitert der Widerruf, bleibt die lokale Sitzung bestehen und
  die vorbereitete Schreibsperre wird freigegeben. Ein bereits ausgestelltes
  Access-Token eines **anderen** Geräts kann GoTrue nicht zurückrufen: Es bleibt
  bis zu seinem Ablauf gültig, nur die Erneuerung ist gesperrt.
- **Altbestände.** Vorhandene Zeilen haben keine `session_id`; sie werden nicht
  nachträglich mit einer erfundenen Kennung versehen, von der 30-Tage-
  Bereinigung der Sitzungsliste entfernt und in der Oberfläche als „Ältere
  Sitzung“ gekennzeichnet statt als aktuell.

Geprüft im Selbsttest-Schritt `session-identity` und in
`src/features/privacy/sessionIdentity.test.ts` (Token-Claim, Gerätekennung,
Upsert-/Löschbereich, „aktuell“ nur für die eigene Sitzung). Nicht geprüft: der
Unique-Index und das Löschen in der Datenbank selbst sowie ein echter Lauf mit
zwei Geräten.

### R1f – Matrix-Zugang beim Ausscheiden

Der Matrix-Zugangstoken ist ein vollwertiges Login. Zwei Dinge müssen deshalb
beim Ausscheiden gelten: Er darf nicht mehr lesbar sein, und er darf am
Homeserver nicht weiter gelten.

- **Lesen nur mit aktiver Mitgliedschaft.** `matrix_credentials` prüft in
  SELECT, INSERT, UPDATE und DELETE `user_id = auth.uid() AND
  public.user_belongs_to_tenant(tenant_id)`
  (`20261129170000_matrix_credentials_active_membership_policy.sql`).
  `user_belongs_to_tenant` ist SECURITY DEFINER mit festem `search_path` und
  verlangt `is_active = true`; wer ausgeschieden ist, sieht auch die eigene
  Zeile nicht mehr. Die frühere Prüfung über `get_user_tenant_ids` bleibt
  funktional gleich, die Bedingung steht jetzt aber sichtbar in der Policy.
- **Sperren unabhängig vom Weg des Ausscheidens.** Ein Trigger auf
  `user_tenant_memberships` legt beim Setzen von `is_active = false` und beim
  Löschen der Mitgliedschaft eine Anforderung in `matrix_revocation_outbox`
  an – aber nur, wenn für dieses Konto und Büro noch ein Token liegt
  (`20261129171000_matrix_revocation_outbox.sql`). Damit greift die Sperrung
  auch, wenn nicht `manage-tenant-user` benutzt wird (direkte SQL-Änderung,
  künftiger Offboarding-Pfad).
- **Wiederholbar statt einmalig protokolliert.** `revoke-matrix-access`
  beansprucht offene Anforderungen (`claim_matrix_revocation_outbox`, `FOR
  UPDATE SKIP LOCKED`, hängende Ansprüche nach 10 Minuten erneut), meldet jedes
  Token über `revokeMatrixAccessForUser` am Homeserver ab (`/logout/all`) und
  löscht die Zeile erst nach Bestätigung. Die Anforderung wird nur geschlossen,
  wenn keine Zeile liegen bleibt; ein nicht erreichbarer Homeserver bleibt
  offen und wird beim nächsten Lauf erneut versucht
  (`planMatrixRevocationQueueOutcome`).
- **Aufruf.** Cron stößt den Lauf alle 10 Minuten an, sobald
  `app.settings.supabase_url` und `app.settings.matrix_revocation_secret`
  gesetzt sind; manuell geht es mit der Service-Role. `verify_jwt = false` ist
  dokumentiert (`docs/security-function-matrix.md`, internal-scheduled); der
  Zugriff hängt am gemeinsamen Secret bzw. an der Service-Role.
- **`manage-tenant-user` bleibt unverändert.** Es meldet weiterhin sofort ab;
  die dabei angelegte Anforderung findet später keine Zeile mehr und schließt
  sich selbst.
- **Abmelden entwertet den Zugang ebenfalls.** `revoke-matrix-session` nimmt
  die Supabase-Sitzung der Person, liest nur die eigenen Zeilen aus
  `matrix_credentials` (RLS), meldet den Token mit `/logout/all` am Homeserver
  ab und löscht die Zeile erst nach Bestätigung oder `M_UNKNOWN_TOKEN`. Der
  Client ruft die Funktion vor dem lokalen Trennen auf, awaited sie mit einem
  Zeitlimit von 4 s und führt die Abmeldung auch bei Fehlschlag fort. Das
  Ergebnis erscheint als eigener Schritt „Matrix-Server-Zugang“ im
  Abmeldebericht; ein nicht erreichbarer Homeserver lässt den Schritt offen,
  statt eine Entwertung vorzutäuschen.

Geprüft im Selbsttest-Schritt `matrix-offboarding-revocation` (Regeln für
Schließen und Offenhalten) und in
`src/features/privacy/matrixRevocationQueue.test.ts`. Für die Abmeldung prüfen
`matrix-server-revocation` und `matrixServerRevocation.test.ts` Erfolg,
already-invalid, Fehlschlag, Zeitlimit und den Abbruch bei neuer Sitzung.
Nicht geprüft: die Migration, der Trigger und der Cron-Lauf gegen eine echte
Datenbank, ein echter Aufruf von `revoke-matrix-session` gegen einen Homeserver
sowie ein Homeserver, der beim ersten Versuch nicht antwortet.

### R1g – Push-Zustellung endet mit dem Gerät

Ein Web-Push-Abo und ein mobiler Token gehörten bisher nur einem Konto, nicht
einem Gerät: Nach der Abmeldung blieben beide Zeilen aktiv, und auf einem
gemeinsam genutzten Rechner konnte die nächste Person weiterhin Meldungen der
abgemeldeten Person sehen. Jetzt gilt
(`src/features/notifications/pushDeviceBinding.ts`,
`pushDeviceRelease.ts`, `20261129190000_push_targets_device_signout.sql`):

- **Jede Registrierung trägt die Gerätekennung.** `push_subscriptions` hat eine
  Spalte `device_id`; `mobile_push_tokens` hatte sie bereits. Geschrieben wird
  sie aus `readDeviceId()` – dieselbe zufällige Kennung wie in `user_sessions`,
  damit Abo, Sitzungszeile und Abmeldung dasselbe Gerät bezeichnen.
- **Abmelden deaktiviert nur dieses Gerät.** `deactivate_my_push_targets`
  (SECURITY DEFINER, prüft `auth.uid()`) setzt Abo und mobilen Token auf
  `is_active = false` und markiert offene Zustellzeilen des Geräts als
  `skipped`, damit eine bereits eingestellte Meldung nicht nachgeliefert wird.
  Andere Geräte des Kontos bleiben unberührt.
- **Auch ohne Client.** Ein Trigger auf `user_sessions` gibt die Zustellung frei,
  sobald die letzte Sitzungszeile eines Geräts verschwindet (Abmeldung,
  serverseitiger Entzug, Aufräumen). Eine zweite Sitzung desselben Geräts hält
  sie am Leben.
- **Anzeigen verschwinden.** `releasePushForDevice` meldet zusätzlich das
  Browser-Abo ab (`pushManager.getSubscription().unsubscribe()`) und schließt
  bereits angezeigte Benachrichtigungen (`getNotifications()`). Schlägt die
  Datenbankfreigabe fehl – etwa weil das Token schon abgelaufen ist –, laufen
  die lokalen Schritte trotzdem; das Problem wird gesammelt und gemeldet.
- **Erneutes Anmelden aktiviert wieder.** `subscribeToPush` schreibt die Zeile
  mit `device_id` und `is_active: true`; `useNotifications` löst das nach einer
  Anmeldung still aus, sobald die Push-Berechtigung vorliegt (einmal je Konto).
- **Alle Abmeldewege.** Die bestätigte Abmeldung und das Sitzungsende ohne
  Abmeldung rufen dieselbe Freigabe auf. Ein fremder Tab beendet die Sitzung
  nicht selbst; der verantwortliche Tab führt die Freigabe aus, der fremde Tab
  übernimmt nur das Ergebnis.

Geprüft im Selbsttest-Schritt `push-device-binding` und in
`src/features/notifications/pushDeviceBinding.test.ts` (Freigabe nur mit Konto
und Gerätekennung, Zeilenform, Reihenfolge, Weiterlaufen bei Fehlern,
folgenlose Wiederholung). Nicht geprüft: ein echter Push an ein echtes Gerät,
das tatsächliche Schließen angezeigter Meldungen im Browser, der Trigger in der
Datenbank und das Abmelden eines FCM-/APNs-Tokens auf dem Mobilgerät (dort
verhindert die Datenbankfreigabe die Zustellung, der Client meldet den Token
nicht selbst ab).

### R1h – Zwischengespeicherte Daten im Arbeitsspeicher

Der globale React-Query-Client (`src/providers/queryClient.ts`) hält
Abfrageergebnisse standardmäßig bis zu 15 Minuten (`gcTime`, `staleTime` 5
Minuten), und die Realtime-Kanäle der Anwendung bleiben offen, solange die
Seite läuft. Der Abmeldeprozess leerte diesen Speicher bisher nicht ausdrücklich.
Bei einem Kontowechsel im selben Tab konnte der nächste Nutzer deshalb kurz
Daten des vorherigen Kontos sehen, wenn ein Cache-Schlüssel nicht ausreichend
an Konto und Mandant gebunden war.

Deshalb (`src/features/privacy/sessionMemoryReset.ts` und `sessionMemory.ts`):

- **Verbindliche Reihenfolge.** `runSessionMemoryReset` bricht zuerst laufende
  Abfragen ab, beendet dann alle Realtime-Kanäle dieses Tabs, leert danach den
  gesamten Query-Cache und setzt zuletzt die registrierten globalen Zustände
  zurück. Realtime endet **vor** dem Leeren, weil ein spätes Ereignis sonst mit
  den noch gültigen Anmeldedaten nachlädt und den frischen Cache wieder füllt;
  das Abbrechen verhindert, dass eine verspätete Antwort hineingeschrieben wird.
- **Ganzer Client statt Schlüsselliste.** Geleert wird der gesamte Client samt
  Mutationen (`queryClient.clear()`), nicht nur Schlüssel mit erkennbarer
  Konto- oder Mandantenkennung – genau die unzureichend gebundenen Schlüssel
  sind das Risiko.
- **Realtime endet.** `supabase.removeAllChannels()` beendet alle Kanäle dieses
  Tabs; nach einer neuen Anmeldung abonnieren die Hooks neu. Andere Tabs und
  Geräte bleiben unberührt.
- **Globale Zustände.** Zustände außerhalb des Caches melden ihr Zurücksetzen
  über `registerSessionStateReset` an. Die Meldungsliste des
  Benachrichtigungs-Providers setzt dabei Liste, Ungelesen- und Gesamtzähler,
  Seite und Filter zurück.
- **Beide Abmeldewege.** Die bestätigte Abmeldung (`useAuth.signOut`) und das
  Sitzungsende ohne Abmeldung (`cleanUpEndedSession`) rufen denselben Reset; ein
  fremder Tab endet seine Sitzung und läuft dort durch das
  Sitzungsende-Aufräumen. Fehler eines Schritts halten die übrigen nicht auf,
  werden gesammelt und als Problem im Abmeldebericht geführt.
- **Nicht Teil des Resets.** Der Abmeldebericht (`signOutCleanup`) bleibt im
  Speicher, sonst gäbe es nichts zu melden; die Schreibsperre bleibt bis zur
  nächsten echten Anmeldung bestehen.

Geprüft im Selbsttest-Schritt `session-memory-reset` und in
`src/features/privacy/sessionMemoryReset.test.ts` (Reihenfolge, Weiterlaufen bei
Fehlern, Problemtexte, optionaler globaler Zustand, Wiederholung). Nicht
geprüft: ein echter Kontowechsel im Browser mit sichtbaren Resten des vorherigen
Kontos; Cache und Kanäle werden über injizierte Schritte geprüft, nicht gegen
einen laufenden Supabase-Client.

#### Repository-eigene Caches (QN-13/QN-27)

Der Notiz-Client hielt zwei Caches ohne Obergrenze: `knownNotes` (letzter Stand
je gesehener Notiz, für „Archivieren rückgängig“) und `ownRevisions` (Ketten
eigener bestätigter Revisionen). Beide wuchsen mit jeder Notiz und jeder
Bearbeitung einer langen Sitzung weiter; die Registry `getNotesRepository` gab
Instanzen eines Kontos oder Arbeitsbereichs nie frei.

Seit `src/features/quick-notes/cacheBridge.ts` (mit den Grenzen aus
`boundedCache.ts`) gilt:

- `knownNotes` hält die 200 zuletzt gesehenen Notizen (LRU). „Rückgängig“
  betrifft die zuletzt bearbeitete Notiz; die geladene Liste bleibt vollständig.
- `ownRevisions` hält höchstens 200 Notizen mit je 20 jüngsten Sprüngen
  Basisstand → bestätigte Revision. Ältere Sprünge fallen heraus; ein unbekannter
  Basisstand bleibt unverändert, statt geraten zu werden.
- Die Registry hält höchstens 8 Arbeitsbereiche je Query-Client und gibt zuerst
  inaktive Instanzen frei (keine Konsumenten mehr). `dispose()` schließt Kanal,
  BroadcastChannel und Zeitgeber, leert Listener und Caches; die Instanz liefert
  danach keinen Cache mehr und schreibt keine Offline-Kopie.
- Abmeldung: Die Schreibsperre (`lockLocalWrites`) gibt die Instanzen des
  betroffenen Kontos sofort frei, auch aus einem anderen Tab. Mandantenwechsel:
  `synchronizeScope` in `useTenant` meldet alle übrigen Instanzen ab
  (`releaseNotesRepositories`).
- Ausstehende Offline-Änderungen überleben: Sie liegen im lokalen Ausgangskorb
  (`noteStorage`), nicht in der Instanz. Eine neue Instanz überlagert sie beim
  nächsten Lesen; erst die Abmeldebereinigung (R1) entfernt sie.

Geprüft in `src/features/quick-notes/boundedCache.test.ts` (Grenzen, LRU,
Kettenlänge, Zyklus), `cacheBridge.test.ts` (Freigabe, Schreibsperre,
Offline-Kopie) und `repository.test.ts` (Freigabe bei Sperre, kein Cache
nach Freigabe, Registry-Grenze, Freigabe nur fremder Arbeitsbereiche, erhaltener
Ausgangskorb). Nicht geprüft: Speicherverbrauch im laufenden Browser über lange
Sitzungen; belegt sind die Cache-Größen, keine Heap-Messungen.

#### Modulgrenzen des Notiz-Repositories (QN-12)

`QuickNotesRepository` enthält nur noch die fachlichen Abläufe; die einzeln
testbaren Regeln liegen daneben und werden von dort delegiert:

- `pagination.ts`: `NotePagination` hält Cursor, Seitenzahl, `hasMore` und die
  Serialisierung von Neuladen und Nachladen.
- `outbox.ts`: Aufbau eines lokalen Vorgangs, Sendbarkeitsregel und
  Wiederholbarkeit.
- `conflict.ts`: Klassifikation eines Fehlschlags, einmaliger Metadaten-Rebase
  und die Meldung für einen wiederholbaren Metadatenkonflikt.
- `cacheBridge.ts`: Query-Cache, begrenzte Sitzungs-Caches, Offline-Kopie und
  die Freigabe-/Schreibsperren.

Die öffentliche Schnittstelle und das Verhalten bleiben unverändert; die
Regressionstests der Module laufen neben `repository.test.ts`.

### R1i – Synchronisation wirklich abbrechen

Das Abmelde-Budget beendete bisher nur das **Warten** auf den Flush; der
Hintergrundlauf konnte danach weiterarbeiten und nach der Bereinigung erneut
lokale Daten erzeugen oder mit einer beendeten Sitzung schreiben. Deshalb
(`src/features/privacy/localSync.ts`, `syncSessionState.ts`):

- **AbortSignal je Flush.** `flushLocalChanges` startet jeden Flush mit einem
eigenen `AbortController`. Beim Ablauf des Budgets wird er abgebrochen; der
Lauf erhält das Signal und reicht es bis in die Supabase-Anfrage weiter
(`.abortSignal(...)` in `sendWrite` und beim Tageszettel-Upsert). Ein Lauf, der
das Signal ignoriert, wird als `timeout` gemeldet, ohne dass die Abmeldung
wartet – aber er schreibt danach nicht mehr, weil jeder weitere Schritt den
Zustand prüft.
- **Verbindliche Schreibprüfung.** `syncWriteAllowed` verlangt: nicht
abgebrochen, lokale Schreiber nicht gesperrt und die beobachtete Sitzung ist
die erwartete (eine noch nicht beobachtete Sitzung blockiert den Start nicht).
`syncWriteAllowedNow` verbindet das mit dem Abbruchsignal und der Schreibsperre;
Notiz-Synchronisation und Tageszettel fragen es **vor jedem Schreibvorgang** –
auch nach einer Serverantwort, bevor sie den Ausgangskorb leeren, den Cache
aktualisieren oder die lokale Kopie schreiben. Der Rebase eines
Metadatenvorgangs (`rebasePatch`) reicht dasselbe Signal bis in `fetchNotes`
weiter, prüft den Sitzungszustand nach der Serverabfrage erneut und schreibt
nach einem Abbruch weder in den Ausgangskorb noch in Cache oder Offline-Kopie
(QN-25).
- **Sitzungsende bricht ab.** `useAuth` meldet jede beobachtete Sitzung an
`noteActiveSessionUser`; `null` (Abmeldung, abgelaufenes Token, widerrufene
Sitzung) bricht alle laufenden Aufträge über `abortActiveLocalSync` ab. Ein
Kontowechsel lässt den alten Lauf nicht weiterschreiben, weil die erwartete
Sitzung nicht mehr passt.
- **Ergebnis getrennt.** Ein Abbruch durch das Sitzungsende erscheint als
`aborted` („Sitzung endet“), ein Budgetablauf als `timeout`; ein echter Fehler
bleibt `failed`. Die Abmeldung fährt in allen Fällen fort und zählt danach den
verbleibenden Verlust.

Geprüft im Selbsttest-Schritt `abortable-sync` sowie in
`src/features/privacy/syncSessionState.test.ts` und
`src/features/privacy/signOutSequence.test.ts` (Signal erreicht den Flush und
wird ausgelöst, Abbruch endet den Lauf, Gate-Regeln, getrennte Status). Nicht
geprüft: ein echter Ablauf mit laufender Supabase-Anfrage im Browser; das
AbortSignal wird an die Anfrage übergeben, aber der Netzabbruch selbst ist nicht
automatisiert beobachtet.

### R1j – Keine veraltete Warnung vor der Löschung

Die Warnung wurde bisher **vor** dem Dialog gezählt und blieb während der
Bestätigung stehen. In dieser Zeit – besonders in anderen Tabs desselben
Browserprofils – konnten weitere Entwürfe, wartende Notizänderungen oder
Tageszettel entstehen; die angezeigte Warnung passte dann nicht mehr zum
Bestand, der gleich gelöscht wird.

Deshalb (`src/features/privacy/useSignOutGuard.tsx`,
`signOutRecheck.ts`, `assessSignOutRisk` in `signOutSequence.ts`):

- **Nach der Bestätigung zuerst sperren.** `lockLocalWrites` läuft synchron vor
  jedem `await`; die zentralen Schreibpfade und jede Synchronisation prüfen die
  Sperre (R1i). In dieser Zeit entsteht in diesem Tab nichts Neues mehr, und
  andere Tabs schreiben nicht mehr in die gemeinsame Warteschlange, sobald die
  Mehr-Tab-Abmeldung sie sperrt.
- **Bestand erneut zählen.** `assessSignOutRisk` liest Schlüssel, wartende
  Notiz-Schreibvorgänge, Tageszettel und Entwürfe erneut – ohne erneute
  Synchronisation, damit die zweite Prüfung nicht wieder am Zeitlimit hängt.
- **Unbekannter Stand ist ein eigener Warnfall.** Scheitert
  `countPendingNoteWrites`, wird der Wert `null` statt `0`. `planSignOutWarning`
  setzt `pendingWritesUnknown` und warnt ausdrücklich, dass der Stand nicht
  geprüft werden konnte und die lokale Notizkopie trotzdem gelöscht wird; eine
  gescheiterte Prüfung erscheint nie als „alles übertragen“. Der Übergang von
  bekannt zu unbekannt gilt in `signOutRiskIncreased` als Zunahme und warnt
  erneut; bleibt der Stand unbekannt, fragt die zweite Prüfung nicht noch einmal.
- **Nur bei Zunahme erneut warnen.** `signOutRiskIncreased` vergleicht die
  Zahlen der angezeigten Warnung mit dem neuen Stand. Mehr Notizänderungen,
  Tageszettel, Einstellungen oder Entwürfe sowie ein neu unbestätigter
  Matrix-Schlüssel lösen einen aktualisierten Hinweis aus; Gleichstand oder
  Rückgang melden ohne zweite Rückfrage ab. Wurde vorher **keine** Warnung
  angezeigt und ist inzwischen ein Risiko entstanden, erscheint sie jetzt.
- **Abbruch gibt die Sperre frei.** Wer die zweite Warnung abbricht, bleibt
  angemeldet; `unlockLocalWrites` hebt die nur für die Prüfung gesetzte Sperre
  wieder auf. Nach der zweiten Bestätigung läuft die Abmeldung bereits gesperrt
  weiter; die Sperre bleibt bis zum Sitzungsende (oder fällt bei einer
  gescheiterten Abmeldung zurück, R1).

Geprüft im Selbsttest-Schritt `signout-recheck` und in
`src/features/privacy/signOutRecheck.test.ts` (Vergleichsregel, Zunahme je
Bestand, Gleichstand/Rückgang, neuer Schlüssel) sowie in
`signOutSequence.test.ts` (`assessSignOutRisk` zählt ohne Sync, eine gescheiterte
Zählung wird ein eigener Warnfall mit `pendingWrites: null`). Nicht geprüft:
der Dialogablauf im Browser mit zwei echten Tabs; die verbleibende Lücke
zwischen zweiter Prüfung und Mehr-Tab-Sperre ist wenige Millisekunden groß,
aber nicht null, weil das Sperren anderer Tabs erst mit der Abmeldung
ausgestrahlt wird (kein reines Sperr-Signal im Kanal).

### R2 – Geteilte und verlorene Geräte

- „Lokale Kopie löschen“ auf `/notes` entfernt Offline-Kopien, wartende
  Änderungen, Entwürfe und die in R5 genannten Bestände des angemeldeten
  Benutzers aus diesem Browser. Danach abmelden, damit auch die Sitzung endet.
- Ein Gerät gilt als geteilt, sobald sich mehr als eine Person anmeldet: jede
  Person meldet sich ab, statt das Fenster offen zu lassen. Die Offline-Kopie
  ist personenbezogen, der Browser-Cache der Anwendung nicht.
- Ein verlorenes Gerät wird über den Sitzungsentzug im Backend behandelt; die
  lokale Kopie lässt sich von hier aus **nicht** löschen. Das ist die in
  „Offline application shell“ beschriebene Grenze: ein Berechtigungsentzug
  erreicht die Offline-Kopie eines bereits gespeicherten Geräts nicht. Deshalb
  begrenzen R1 und R3 die Lebensdauer der Kopie, statt sie für unbegrenzt zu
  halten. Ein Editor-Entwurf verschwindet dagegen, sobald der Server den
  Zugriff auf genau diese Notiz bei einem Lese- oder Schreibversuch ausdrücklich
  ablehnt. Ein abgelaufenes JWT oder die generische Mandanten-Ablehnung der
  Liste genügt dafür nicht.
- Bildschirmsperre und Geräteverschlüsselung bleiben vorausgesetzt; die App
  ersetzt sie nicht.

### R3 – Ablaufdauer

| Lokale Daten | Frist | Verhalten |
| --- | --- | --- |
| Offline-Kopie des Serverstands (IndexedDB-Snapshot) | 14 Tage | Beim Lesen verworfen und gelöscht; ohne Verbindung erscheint die Notizliste leer. |
| Editor-Entwurf (localStorage) | 30 Tage nach letzter Änderung | Beim Öffnen des Editors gelöscht; der Entwurf wird nicht mehr angeboten. Zusätzlich nach bestätigter Löschung oder ausdrücklicher Serverablehnung (`42501`) der betroffenen Notiz; ein abgelaufenes JWT, die generische Mandanten-Ablehnung, eine fehlende Seite oder ein Offline-Stand genügen nicht. |
| Wartende Schreibvorgänge (Outbox) | keine automatische Frist | Sie sind ungesendete Arbeit. Sie verschwinden nur durch erfolgreiche Synchronisierung, ausdrückliche Bestätigung bei der Abmeldung oder „Lokale Kopie löschen“. |

Bestände aus der Zeit vor dieser Regel haben keinen Zeitstempel. Sie bleiben
lesbar und erhalten bei der ersten Lesung einen Zeitstempel, altern also ab
diesem Moment. Nach einem erfolgreichen Online-Laden wird die Kopie ohnehin neu
geschrieben.

**Verwaiste Editor-Entwürfe (QN-15).** Ein Entwurf ist an
`quick-note-draft:<userId>:<tenantId>:edit:<noteId>` gebunden. Entfernt wird er
nur durch ein bestätigtes Serverereignis:

- eine erfolgreiche Lösch-RPC (`delete_quick_note_with_links`,
  `purge_quick_note_with_links`) oder die Serverquittung einer über den
  Ausgangskorb übertragenen `deleted_at`-Änderung;
- ein Echtzeit-Ereignis, das `deleted_at` setzt oder die Zeile endgültig
  löscht;
- eine ausdrückliche Serverablehnung mit `42501` beim Schreiben oder gezielten
  Laden einer Notiz; ein Sitzungsfehler (abgelaufenes JWT) entwertet keinen
  Entwurf, weil der Zugriff nach dem Neuanmelden wieder gilt.
- Nur bei ausdrücklicher Ablehnung des ganzen Arbeitsbereichs (etwa „gesperrt“
  oder „Mitgliedschaft beendet“) werden alle Editor-Entwürfe dieses
  Arbeitsbereichs entfernt. Die generische Meldung „Kein Zugriff auf diesen
  Mandanten“ der mandantenweiten Lese-RPC zählt nicht dazu: Sie kann auch eine
  abgelaufene Sitzung oder einen einzelnen Zugriff meinen.

Eine unvollständige Seite, ein leerer Offline-Snapshot oder ein Netzfehler sind
kein Löschbeweis und lösen nichts aus. Erfassungsentwürfe (`capture`) und
Entwürfe anderer Konten oder Mandanten bleiben erhalten. Wartende
Outbox-Vorgänge werden nicht gelöscht; ihr Text bleibt als ungesendete Arbeit
verfügbar. Ein nur über eine geänderte Freigabeliste erkannter Entzug bleibt bis
zur nächsten Serverablehnung oder zum 30-Tage-Ablauf unentdeckt. Geprüft wird
das in `localRetention.test.ts`, `repository.test.ts`, `gateway.test.ts` und im
Selbsttest-Schritt `orphan-draft-cleanup`; ein echter Mehrgeräte- oder
Offline-Browserlauf ist nicht automatisiert.

### R3a – Serverseitige Aufbewahrung und Grenzen

Die Offline-Kopie ist begrenzt (R3); der Serverbestand seit Stufe 1 ebenfalls:
Schreibquittungen nach 30 Tagen, Papierkorb nach `permanent_delete_at`,
Versionen auf die letzten 20 je Notiz und 90 Tage (neueste bleibt immer),
Inhalt höchstens 100.000 und Titel höchstens 300 Zeichen. Die Details, die
Stapelgrenzen und der offene `validate constraint`-Schritt stehen in
[scaling.md](scaling.md); die Längen prüft die Oberfläche vor dem lokalen
Speichern mit denselben Werten.

### R4 – Verschlüsselung: bewusst nicht umgesetzt

Für den Offline-Betrieb muss der Schlüssel ohne Eingabe verfügbar sein. Ein im
selben Browserprofil gespeicherter Schlüssel (auch nicht-exportierbar über
WebCrypto) schützt deshalb nicht gegen genau die Fälle, die hier zählen: offene
Sitzung, entsperrtes Gerät, Kopie des Profils. Er würde nur Datei-Ebene
einzelner Datenbankdateien abschirmen und dafür Synchronisierung, Konfliktauflösung
und Fehlerbehebung erschweren. Die Entscheidung lautet daher:

- **Keine Scheinverschlüsselung** mit einem im Browser abgelegten Schlüssel.
- Schutz kommt aus Datensparsamkeit (nur Serverstand und eigener Entwurf),
  kurzer Lebensdauer (R3) und vollständiger Bereinigung (R1/R2).
- Eine echte Verbesserung wäre ein benutzerseitiges Geheimnis (Passphrase oder
  WebAuthn-PRF), aus dem der Schlüssel abgeleitet wird. Das ändert die
  Offline-Bedienung und den Wiederherstellungsweg und braucht eine eigene
  Entscheidung; es ist hier nicht vorbereitet.

### R5 – Weitere sensible lokale Bestände

Die Notiz-Kopie ist nicht der einzige Inhalt im Browserprofil. Dieselbe
Bereinigung (Abmeldung und „Lokale Kopie löschen“) entfernt deshalb auch:

| Bestand | Schlüssel | Behandlung |
| --- | --- | --- |
| Matrix-Wiederherstellungsschlüssel | `matrix_recovery_key:<matrixId>` | Geheimnis; entsperrt den Ende-zu-Ende-Schlüsselbund. Wird entfernt – danach hilft nur eine zweite Kopie (sicher notiert, als Passphrase hinterlegt oder auf einem anderen angemeldeten Gerät). Die Abmeldung warnt vorher ausdrücklich, solange keine Kopie bestätigt ist (R1); „Lokale Kopie löschen“ nennt ihn im Dialog. |
| Bestätigte Schlüsselkopie | `matrix_recovery_key_confirmed:<matrixId>` | Kein Geheimnis, nur die Bestätigung des Nutzers. Solange sie fehlt, warnt die Abmeldung (R1/R1a). Wird mit den Matrix-Geheimnissen entfernt. |
| Matrix-Gerätekennung | `matrix_device_id:<matrixId>` | Wird entfernt; das Gerät muss sich neu anmelden. |
| Zuordnung Matrix-ID → Konto | `matrix_owner:<matrixId>:<userId>` | Enthält kein Geheimnis, nur beide Kennungen. Sie ist nötig, weil die Matrix-Geheimnisse unter der Matrix-ID liegen, die Bereinigung aber mit der Supabase-ID arbeitet; ohne sie ließen sich Warnung und Löschung nicht zuordnen. Wird mit den Matrix-Geheimnissen entfernt. |
| Matrix-Schlüsselbund (IndexedDB) | `matrix-js-sdk::matrix-sdk-crypto`, `matrix-js-sdk::matrix-sdk-crypto-meta` | Geräteweiter Rust-Crypto-Store samt Metadatenbank, ohne Benutzer-ID. Wird nur gelöscht, wenn dieses Konto Matrix nutzt (Zuordnung vorhanden), damit eine andere Person im selben Browserprofil ihre Schlüssel behält. Eine noch offene Matrix-Verbindung kann die Löschung bis zum Schließen blockieren; die Bereinigung wartet nicht darauf. |
| Tageszettel-Kopie | `day-slip-v2:<userId>:<tenantId>` | Enthält Tagesinhalte samt ungesendeter Änderungen (`dirtyDays`, `settingsDirty`). Wird entfernt; die Abmeldung warnt vorher, wenn solche Änderungen warten (R1). |
| Ältere Tageszettel ohne Kontobezug | `day-slip-v2`, `day-slip-recurring-v2`, `day-slip-day-templates-v1` | Nicht zuordenbar und deshalb bei jeder Bereinigung entfernt. Ein späterer Import ist danach nicht mehr möglich. |
| Letzte Suchbegriffe | `global-search-recent` | Können Namen, Vorgänge und Themen enthalten. Werden entfernt. |
| Zuletzt besuchte Seiten | `nav-recently-visited` | Wird entfernt. |
| Eigener Benachrichtigungston | `custom_notification_sound` | Audiodatei als Data-URL. Wird entfernt. |
| Ausgeblendete Sondertage, Matrix-Ungelesen-Zähler | `mywork-dashboard-special-day-dismissals`, `matrix_unread_count` | Werden entfernt. |
| Zwischengespeicherte Arbeitsbereiche | `tenant-memberships:<userId>` | Wird entfernt; die Liste kommt beim nächsten Anmelden vom Server. |
| Zuletzt gewählter Arbeitsbereich | `currentTenantId`, `currentTenantId_<userId>` | Wird entfernt; die Auswahl kommt beim nächsten Anmelden neu. |
| Übertragungsstand der Navigationszähler | `navigation_visit_sync` | Zwischenspeicher für die geräteübergreifende Synchronisierung. Wird entfernt. |
| Gelesen-Marker der Benachrichtigungen | `notifications_marked_read`, `notifications-update-<userId>` | Werden entfernt; die Zähler kommen vom Server. |
| Entwurf für Büro-Feedback | `office-feedback-draft:<tenantId>:<userId>:<eventId>` | Freitext zu einem Termin. Wird entfernt; ein nicht abgeschickter Entwurf ist danach weg. |
| Entwürfe im Wahlkreis-Editor | `election-editor-drafts:v1:<userId>` | Teilweise ausgefüllte Formulare. Werden entfernt; veröffentlichte Daten bleiben. |
| Heutige Notiz-Nachfassungen | `quick-note-follow-ups:<userId>:<tenantId>:<tag>` | Werden entfernt; die Nachfassungen sind nur eine Tageshilfe. |
| Selbsttest-Berichte | `selftest:runs:v2:<tenantId>:<userId>` | Enthalten Prüfnamen und Fehlermeldungen. Werden entfernt. |
| Abmelde-Merker | `local_data_signout:<userId>` | Kein Geheimnis, nur ein Zeitstempel. Bleibt absichtlich liegen, damit schlafende Tabs die Abmeldung nachholen können; eine Zeitgrenze gibt es nicht (R1c). |
| Ausstehende Nachbereinigung | `local_data_cleanup_pending` | Konto-ID, Zeitpunkt, Grund und Versuche, keine Inhalte. Bleibt ohne Anmeldung liegen und wird beim nächsten Start abgearbeitet (R1c); höchstens zehn Einträge. |
| Schreibsperre (pro Tab) | `local_write_lock:<userId>` in `sessionStorage` | Kein Geheimnis, nur Grund und Zeitpunkt. Bleibt bis zur nächsten echten Anmeldung oder bis die Abmeldung scheitert; verhindert, dass ein Tab nach der Bereinigung weiter schreibt (R1c). |

Regeln und Grenzen:

- Notiz-Entwürfe (`quick-note-draft:`) zählt und löscht die Notiz-Bereinigung;
  das Register führt sie als `other-cleanup`, damit nichts doppelt gezählt wird.
- Reine Einstellungen bleiben (`keep`): Theme, Sidebar-Breite, Spaltenansichten,
  Tageszettel-Andocken, Feature-Flags, Widget- und Schnellaktions-Konfiguration,
  Stakeholder-Voreinstellungen und Favoriten enthalten keinen Arbeitsinhalt.
  Auch die Supabase-Sitzung (`sb-…`) bleibt – sie endet mit der Abmeldung.
- Fremde Benutzer im selben Browserprofil bleiben unberührt. Ausnahme sind die
  nicht zuordenbaren Altbestände oben: sie lassen sich keinem Konto beweisen und
  werden nicht unbegrenzt aufbewahrt.
- Matrix-Geheimnisse ohne Zuordnung (Stand vor dieser Regel) bleiben liegen, bis
  die Matrix-Zugangsdaten das nächste Mal geladen oder gespeichert werden; dann
  entsteht die Zuordnung und der nächste Abmeldeweg findet sie.
- Nicht Teil der Bereinigung: der Service-Worker-Cache (nur die öffentliche
  Anwendungshülle), Sitzungscookies (sie enden mit der Abmeldung) und der
  Browser-Verlauf außerhalb der App.
- Die Reihenfolge ist absichtlich: zuerst die kleinen Schlüssel (gelingen auch
  bei blockiertem IndexedDB), dann Notiz-Snapshots und Ausgangskorb, zuletzt der
  Matrix-Schlüsselspeicher. Vor allem liegt die begrenzte Übertragung (R1b),
  damit nur der tatsächlich verbleibende Verlust gelöscht wird.
- Der Matrix-Wiederherstellungsschlüssel ist der einzige Bestand, dessen Verlust
  sich ohne zweite Kopie auch mit den Serverdaten nicht beheben lässt. Deshalb
  ist die Abmeldung bestätigungspflichtig, solange er auf dem Gerät liegt, und
  der Warntext nennt Schlüssel, Schlüsselspeicher und die Folge für verschlüsselte
  Nachrichten. Eine abgelaufene Sitzung (`SIGNED_OUT` ohne Abmeldeweg) löscht ihn
  nicht, weil dann keine Bereinigung läuft.

Umgesetzt in `src/features/privacy/localData.ts` (Regeln, Auswahl, Löschung) und
`src/features/privacy/localCleanup.ts` (gemeinsame Reihenfolge). Geprüft durch
`src/features/privacy/localData.test.ts` und die Selbsttest-Schritte
`local-data-cleanup` und `local-data-registry`; das tatsächliche Löschen im
Browser prüft kein automatisierter Test.

### R5a – Register und Abdeckungswächter

`LOCAL_DATA_RULES` in `src/features/privacy/localData.ts` ist das **eine**
Register aller lokalen Bestände. Jede Regel deklariert

- `patterns`: die Schlüsselformen (`*` steht für einen variablen Teil),
- `disposition`: `purge` (das Register löscht beim Abmelden), `other-cleanup`
  (eine andere Bereinigung löscht, z. B. die Notiz-Kopie) oder `keep`
  (Einstellungen und Sitzung bleiben bewusst),
- `category` und `ownership` für Anzeige und Zuordnung,
- `match`: die reine Prüfung, ob ein Schlüssel zu dieser Person gehört.

`LOCAL_DATA_STORES` deklariert die IndexedDB-Datenbanken
(`landtagsos-quick-notes` gehört der Notiz-Bereinigung, die beiden
`matrix-js-sdk::matrix-sdk-crypto*` dem Register).
`LOCAL_DATA_DYNAMIC_KEY_SITES` nennt die Dateien, deren Schlüssel erst zur
Laufzeit entstehen (Parameter, Builder-Funktionen, Supabase-Sitzung), jeweils mit
der Regel, die die Form deklariert.

Der Wächter liest den Quelltext unter `src/` (ohne Tests) und schlägt fehl,
sobald eine Stelle `localStorage`/`sessionStorage` oder `indexedDB.open` mit
einem Schlüssel benutzt, den keine Regel deckt – oder wenn eine dynamische
Fundstelle keine Zuordnung hat. Er löst String-Konstanten und Template-Literale
auf, damit `STORAGE_KEY` und zusammengesetzte Schlüssel als echte Form geprüft
werden.

```sh
npm run check:local-data-registry          # prüfen, Exit 1 bei Lücke
node scripts/check-local-data-registry.mjs --report   # alle Fundstellen anzeigen
```

Damit ist ein neuer Bestand nicht mehr still möglich: Wer einen Schlüssel
hinzufügt, muss ihn im Register deklarieren (oder als dynamische Fundstelle
begründen). Die beiden vorher fehlenden Entwürfe – `office-feedback-draft:` und
`election-editor-drafts:` – sind damit deklariert und verschwinden beim Abmelden
mit.

## Einheitlicher Schreibpfad (verbindlich)

Vor `20261128310000_quick_note_single_write_path.sql` prüfte nur
`save_quick_note` den Revisionsstand. Direkte Tabellenupdates konnten `title` und
`content` ändern, ohne eine Version zu schreiben, und Clients durften Versionen
und Schreibquittungen selbst einfügen – damit war Historie fälschbar und eine
vorab hinterlegte Quittung konnte einen Schreibvorgang vortäuschen.

| Schreibart | Weg | Prüfung |
| --- | --- | --- |
| Inhalt und Titel (`title`, `content`) | ausschließlich `save_quick_note` | Revisionsvergleich, Version je Änderung, Belegquittung |
| Metadaten der Notizoberfläche (pinnen, Farbe, Priorität, Archiv, Wiedervorlage, Verknüpfung) | `update_quick_note(p_tenant_id, p_note_id, p_operation_id, p_actor_id, p_base_revision, p_patch)` | Revisionsvergleich, Feld-Whitelist, Zugriffsprüfung, Vorgangsquittung; **nur aktive Notizen** (`deleted_at is null`) |
| Verknüpfungspflege, Jour fixe, Besprechungsergebnis | direkte Spaltenupdates unter Invoker-RLS | Spaltenrechte ohne `title`, `content`, `revision`, `user_id`, `tenant_id`; Trigger prüft Mandantenbezug und Feldgrenzen |
| Papierkorb – **kein Löschen** | `update_quick_note` bei aktiven Notizen; im Archiv schmale Spaltenupdates auf `deleted_at` und `permanent_delete_at` (Wiederherstellen, Frist ändern) | `deleted_at`/`permanent_delete_at` sind absichtlich direkt schreibbar; die Zeile bleibt bestehen |
| In den Papierkorb mit Verknüpfungsbehandlung | `delete_quick_note_with_links` | setzt `deleted_at`/`permanent_delete_at`, behandelt optional Aufgabe, Entscheidung, Vorgang und Besprechung – löscht keine Zeile |
| Endgültig löschen | `purge_quick_note_with_links` | nur die eigene Notiz und nur im Papierkorb; Verknüpfungen bleiben bestehen; direktes `delete` ist entzogen |
| Versionshistorie, Schreibquittungen | nur innerhalb von `save_quick_note` | Clients haben ausschließlich `select`; `insert`, `update`, `delete` sind entzogen |

Weitere Regeln:

- Der Revisionsstand ist unteilbar: Der Trigger lehnt Rückschritte und Sprünge
  mit `PT409` und der Marke `NOTE_CONFLICT` ab. `revision` ist für Clients keine
  schreibbare Spalte.
- Der Papierkorb ist kein Löschen, sondern ein Zustand aus `deleted_at` und
  `permanent_delete_at`. `update_quick_note` nimmt deshalb nur aktive Notizen an;
  Wiederherstellen und Friständerung im Archiv laufen über die schmalen
  Spaltenrechte. Diese Ausnahme ist gewollt und im PGlite-Harness festgehalten.
- Eine Zeile entfernt ausschließlich `purge_quick_note_with_links` (eigene Notiz
  im Papierkorb). `delete_quick_note_with_links` verschiebt eine aktive Notiz in
  den Papierkorb und behandelt dabei Verknüpfungen; ein direktes `delete` bleibt
  entzogen.
- `update_quick_note` nimmt nur die Metadatenfelder an. `title`, `content`,
  `revision`, `user_id` und `tenant_id` im Patch werden mit „Nicht erlaubte
  Felder“ abgewiesen; Inhalte gehören in `save_quick_note`.
- `save_quick_note` ist `security definer`, weil nur sie Versionen und
  Quittungen schreiben darf. Mandant, Mitgliedschaft, Bearbeitungsrecht und
  Akteur (`p_actor_id = auth.uid()`) prüft sie weiterhin selbst.
- Die Feldgrenzen für freigegebene Notizen und Besprechungsteilnehmer bleiben
  im Trigger; sie gelten auch für Aufrufe über die RPCs.

Verifikation gegen eine echte Engine (PGlite), inklusive der neuen Rechte- und
Revisionsfälle:

```sh
npm install --no-save --no-audit --no-fund --legacy-peer-deps @electric-sql/pglite
node scripts/verify-quick-notes-db.mjs ./node_modules/@electric-sql/pglite/dist/index.js
```

Der Selbsttest `quick-note-lifecycle` prüft denselben Pfad im Mandanten:
Inhaltsupdate, Versions- und Quittungsinsert müssen scheitern, ein veralteter
Revisionsstand muss `PT409` liefern.

Der Harness vergleicht zusätzlich die tatsächlich gewährten Update-Spalten
(`has_column_privilege` für `authenticated`) mit dem `allowed`-Array der
installierten `update_quick_note`-Fassung und mit den `GRANT UPDATE(...)`-Zeilen
der Live-Baseline. Alle drei Listen müssen exakt gleich sein; ein Tabellenrecht
auf `UPDATE` oder `DELETE` darf daneben nicht bestehen, und seit
`20261205140000_quick_note_revoke_direct_insert.sql` hat `authenticated` (wie
`anon`) auch kein `INSERT` mehr (Audit QN-14): Neuanlagen laufen ausschließlich
über `save_quick_note`. Beide Harnesses prüfen dieses Recht und legen eine
Notiz weiterhin regulär über die RPC an. So fallen neue Spalten in der einen
Liste auf, bevor sie in der anderen fehlen.

Beide Datenbank-Harnesses prüfen denselben Schemastand (Audit QN-28):
`verify-quick-notes-db.mjs` spielt die Migrationskette bis
`20261205140000_quick_note_revoke_direct_insert.sql` ein, ruft `save_quick_note` mit
der vollständigen aktuellen Signatur (inklusive `p_color` und `p_is_pinned`) auf
und liest die erwarteten RPC-Signaturen aus der Live-Baseline
(`20261130110000_live_schema_baseline.sql`). Je Funktion darf genau eine Fassung
bestehen, und ihre Argumenttypen müssen der Baseline entsprechen; eine alte
Überladung wie `update_quick_note(uuid, uuid, integer, jsonb)` würde den Lauf
abbrechen. `test-quick-note-tenant-boundary.mjs` entnimmt die Spaltenrechte
ebenfalls der Baseline und prüft nach der Migration die Policy-Namen auf
`quick_notes` sowie auf den Freigabe- und Versionstabellen. Ein Signatur- oder
Rechtewechsel in der Baseline schlägt damit in beiden Harnesses fehl, statt in
einer veralteten Kopie zu bestehen.

### Integrationstest des Schreibpfads (QN-01/QN-21)

`src/features/quick-notes/writePath.integration.test.ts` fährt den Schreibpfad
ohne Attrappen im Anwendungscode: `QuickNotesRepository.queue` → echter
IndexedDB-Ausgangskorb (`storage.ts`) → `sendWrite` → echter
`@supabase/supabase-js`-Client über HTTP. Auf der Gegenseite antwortet
`src/test/postgrestRpcDouble.ts` auf `POST /rest/v1/rpc/<funktion>` mit dem
PostgREST-Umschlag und den Regeln der SQL-RPCs: Revisionsvergleich,
`PT409`/`NOTE_CONFLICT`, eine Quittung je `p_operation_id` und eine
Versionszeile vor jeder Inhaltsänderung.

Geprüft werden Anlegen (mit den vollständigen zehn Argumenten von
`save_quick_note`, `apikey`-Kopfzeile und `p_color`/`p_is_pinned`), Bearbeiten
mit Basisrevision, Checklistenänderung, eine veraltete Basisrevision als
Konflikt ohne Textverlust, die Wiederholung einer quittierten Operation nach
verlorener Antwort (keine zweite Revision) und eine Kette aus Anlegen und zwei
Bearbeitungen, nach der die Outbox leer ist.

```sh
npx vitest run src/features/quick-notes/writePath.integration.test.ts
```

Grenze: Das Doppel ersetzt den PostgREST-Prozess, nicht die Regeln. Die SQL-Seite
derselben Fälle prüft `scripts/verify-quick-notes-db.mjs` gegen eine echte
PostgreSQL-Engine (PGlite). Ein echter PostgREST-Prozess und eine echte
Supabase-Instanz stehen in dieser Umgebung nicht zur Verfügung.

### RPC-Namen und Argumente gegen die Database-Args (QN-01)

`scripts/check-supabase-rpc-types.mjs` prüft neben dem Funktionsnamen jetzt auch
die Argumentnamen statisch auflösbarer Aufrufe gegen `Functions[name].Args` in
`types.ts`:

- **fehlendes Pflichtargument**: In der Signatur ohne `?` deklariert, im
  Objekt-Literal aber nicht vorhanden.
- **falsch benannt**: unbekannter Name, der einem erlaubten Namen bis auf zwei
  Zeichen ähnelt (ohne `p_`, Unterstriche und Groß-/Kleinschreibung); der
  Befund nennt den erwarteten Namen. Derselbe Aufruf wird dann nicht zusätzlich
  als „fehlend“ gemeldet.
- **unbekannt**: Name, der in keiner Signatur der Funktion vorkommt (z. B. ein
  Argument, das die SQL-Funktion nicht kennt – PostgREST lehnt den Aufruf ab).
- Überladungen (Union mehrerer Signaturen) werden konservativ zusammengeführt:
  Pflicht ist nur, was in jeder Signatur fehlt; erlaubt ist die Vereinigung
  aller Namen. Das vermeidet falsche Fehlende-Meldungen bei Aufrufen, die eine
  der Varianten bedienen.

Argumentnamen werden statisch aufgelöst aus:

- **Objekt-Literalen** im Aufruf, auch über `as const` oder `satisfies`;
- **lokalen `const`-Objekten** derselben Datei (`const args = { … } satisfies …;`
  `supabase.rpc("…", args)`), auch wenn sie vor dem Aufruf deklariert werden;
- **Spreads aus diesen Quellen**, auch verschachtelt (`{ ...basis, p_limit: 10 }`,
  `{ ...seite, ...(cursor ? { p_cursor: cursor } : {}) }`);
- **bedingten Spreads mit zwei Objekt-Literalen** (`...(aktiv ? { p_watch: true } : {})`).

Die Auflösung ist bereichsbewusst und konservativ: Sie nimmt nur die
nächstgelegene vorherige Bindung, respektiert verdeckende Parameter, `let`,
Importe und Destrukturierung, bricht Zyklen ab und endet nach fünf
Verschachtelungen. Ein Aufruf bleibt lieber ungeprüft als falsch gemeldet.

**Weiterhin ungeprüft** – gesondert und ohne Fehlerstatus berichtet:

- **dynamische Funktionsnamen** aus generischen RPC-Helfern, Test-Doubles und
  zusammengesetzten Namen (8 Aufrufe, z. B. `decisionRpc(name, args)` in
  `src/features/decisions/api.ts`, RPC-Fälschungen in Tests);
- **Argumente ohne auflösbare Quelle** (9 Aufrufe): Funktionsparameter und deren
  Felder (`args: PageArgs` in `src/features/parlis/page.ts`, `request.args` in
  `src/features/knowledge/laws/hooks.ts` und `proceedingsHooks.ts`) sowie
  Rückgaben von Funktionsaufrufen (`followUpTaskFromLive(...)` in
  `src/pages/BriefingLivePage.tsx`);
- **Spreads aus nicht auflösbarer Quelle** (2 Aufrufe): Parameter-Objekte wie
  `{ _tenant: tenant, ...args }` in `useOfficeDebriefInbox.ts` und
  `{ ...request.args, p_tenant }` in `proceedingsHooks.ts`. Dort werden nur die
  bekannten Namen geprüft; auf fehlende Pflichtargumente wird bewusst nicht
  geschlossen;
- **berechnete Eigenschaftsnamen**, `Args`, die im Typ kein Literal sind, und
  Aufrufe ohne Argumentobjekt.

Vorbestehende Abweichungen stehen mit Begründung in
`scripts/supabase-rpc-args-baseline.json`. Sie bleiben im Bericht sichtbar,
zählen aber nicht als neuer Befund; ein Baseline-Eintrag ohne aktuellen Befund
lässt den Lauf fehlschlagen, damit die Datei nicht veraltet. Derzeit
dokumentiert: `request_birthday_congratulations` schickt zusätzlich `_action`
und `advance_appointment_briefing` zusätzlich `_note`, obwohl die SQL-Signaturen
diese Argumente nicht kennen (beide außerhalb der Notizen; offen ist, ob der
Aufruf korrigiert oder die Signatur per Migration erweitert wird).

Aktueller Stand: 346 RPC-Namen aus 578 Aufrufen abgebildet, 558 Argumentlisten
statisch geprüft (davon 2 mit unvollständiger Liste), 0 neue Abweichungen,
8 dynamische Namen und 11 nicht statisch auflösbare Argumentlisten bleiben
ungeprüft.

```sh
npm run check:supabase-rpc-types
npm run test:supabase-rpc-types
```

## Offline application shell

The existing unified push/COI service worker also caches the public application
shell. The build plugin emits a versioned asset list for the entry and notes
route. Other public hashed assets are cached when used. API responses, notes,
tokens and cross-origin responses never enter Cache Storage. Notes are kept in
user/tenant-scoped IndexedDB; authentication remains managed by Supabase.

Offline reload requires a prior successful online visit that installed the shell
and an existing sign-in. It does not bypass login or allow a new sign-in without
network access. Tenant metadata uses a previously verified, user-scoped snapshot
while offline and is revalidated on reconnect. The server rechecks membership,
actor identity, sharing permissions and revisions for every queued write. A
revocation while disconnected cannot retract a local copy already on the device;
on confirmed authorization failure the server-content snapshot is removed, while
unsynced local work remains recoverable. Clearing browser site data removes local
copies and unsynced work. Abmeldung und „Lokale Kopie löschen“ entfernen sie
gezielt; die Fristen aus R3 begrenzen den Rest. Signing out warns explicitly
before it deletes the Matrix recovery key and the crypto store, because without
a second copy of that key encrypted messages stay locked for good.

## Migration and rollout

Apply `20261104120000_delete_quick_note_with_links_atomically.sql`, then
`20261104220000_quick_notes_tenants_and_sync.sql` before deploying the new client.
There is no client fallback to the old unscoped query or write path. Deploy the
new mobile client as well; mobile note entry points now supply their tenant.

The migration derives an existing note's tenant from a single consistent linked
record tenant, then the existing profile tenant, then an unambiguous single
active membership. It never chooses an arbitrary tenant for a multi-tenant user.
The backfill preserves existing edit timestamps for the 30-day review.
Unresolvable notes are retained with NULL tenant and hidden by restrictive RLS;
the migration emits a count warning. Existing invalid/ambiguous global grants are
also retained but inaccessible. Review and map these as an administrator before
considering the migration complete:

```sql
select id, user_id, task_id, meeting_id, decision_id, case_item_id, topic_backlog_id
from public.quick_notes where tenant_id is null;
select id, user_id, shared_with_user_id
from public.quick_note_global_shares where tenant_id is null;
```

For an unresolved note, verify its intended tenant and all linked records, then
assign `tenant_id` with an administrative migration/service role. Do not bulk map
to “the first tenant”. Recreate invalid global grants only after both parties'
active membership and the intended workspace are confirmed.

Restrictive note RLS also constrains older meeting/public-meeting policies.
Owner and tenant cannot be reassigned by clients; shared editors can change only
content and colors, and meeting participants only the meeting result. Related
objects must belong to the same tenant. Shares and versions derive and validate
their tenant server-side. Old unrestricted share helper RPCs are restricted to
the caller. Row-level policies remain authoritative even when a client omits a
filter. The delete-with-links RPC remains atomic and honors these policies.

In the consolidated live schema the restrictive boundary had been lost with the
baseline; `20261204009400_quick_note_tenant_boundary.sql` restores it there:

- `quick_notes_tenant_boundary` is `RESTRICTIVE FOR ALL` and requires both
  `auth.uid()` and `quick_note_member(tenant_id, auth.uid())`. A member who left
  the tenant therefore reads none of their old notes and cannot pin, archive or
  trash them; notes with `tenant_id IS NULL` stay hidden for everyone.
- Shared-note reads and shared edits go through `quick_note_access(id[, true])`
  instead of the fan-out helpers. Share, global-share and version policies also
  require active membership of the owner and the recipient, so a note can no
  longer be shared into another tenant.
- The meeting policies join `meetings` on `meetings.tenant_id =
  quick_notes.tenant_id`; a `is_public` meeting in one tenant no longer exposes
  another tenant's linked note, and participation alone (without membership)
  does not allow writing the meeting result.
- The insert trigger rejects `user_id <> auth.uid()` and any `tenant_id` without
  active membership, closing cross-tenant content injection even for roles that
  bypass RLS.
- `anon` has no table privileges on `quick_notes`, `quick_note_shares` or
  `quick_note_global_shares`; `TRUNCATE`/`REFERENCES`/`TRIGGER`/`MAINTAIN` are
  revoked from `authenticated`, and the fan-out helpers
  (`get_shared_note_ids`, `get_globally_shared_user_ids`, `is_note_owner`) are
  only executable by `service_role`. `INSERT` on `quick_notes` is revoked from
  `authenticated` and `anon` (audit QN-14); every create path uses
  `save_quick_note`, and a direct insert fails with `42501`.

Shares that already point at non-members are retained but invisible; the
migration reports their count as a warning so an administrator can review them.

## Verification

```sh
node node_modules/vitest/vitest.mjs run src/features/quick-notes src/hooks/useQuickNoteDraft.test.tsx src/hooks/useQuickNotes.delete.test.tsx src/components/my-work/MyWorkQuickCapture.test.tsx src/components/shared/quickNoteBoard.test.ts
```

The database harness uses a temporary PGlite database with real RLS, transactions,
triggers and separate actors. The browser harness uses real Chromium IndexedDB
and service workers. Both accept an external module path so they can run without
adding production dependencies:

```sh
npm install --prefix /tmp/notes-db @electric-sql/pglite
node scripts/verify-quick-notes-db.mjs /tmp/notes-db/node_modules/@electric-sql/pglite/dist/index.js
# Zwei Mandanten und ein ausgeschiedenes Mitglied: belegt die Lücke im
# Live-Stand und ihre Schließung durch 20261204009400.
npm install --prefix tests/database
node scripts/test-quick-note-tenant-boundary.mjs
# With Playwright and Chromium installed locally:
QUICK_NOTES_CHROMIUM=/usr/bin/chromium node scripts/verify-quick-notes-browser.mjs /path/to/playwright/index.mjs
```

### Outbox-Diagnose und Einzelreparatur (Audit FG-3)

Die Synchronisationsanzeige beschreibt jeden fehlgeschlagenen Vorgang jetzt mit
Vorgangsart („Neue Notiz“, „Textänderung“, „Eigenschaften“), relativem Alter und
Fehlerklasse (Konflikt, Berechtigung, Verbindung, Datenfehler, Nicht gefunden,
Unbekannt). Die Einordnung liegt in `syncStatus.ts` und ändert weder den
Outbox-Inhalt noch die Serverregeln; sie liest nur den gespeicherten Vorgang und
seine Fehlermeldung.

Eine blockierte Kette erscheint als **eine** Karte an ihrer fehlgeschlagenen
Wurzel. Die Karte nennt den Vorgänger, auf den gewartet wird, und listet die
blockierten Nachfolger mit Art und Status. Dadurch entstehen keine mehreren,
scheinbar unabhängigen Reparaturknöpfe für dieselbe Kette. Fehlgeschlagene
Nachfolger einer fehlgeschlagenen Wurzel erscheinen in deren Kette, nicht als
eigene Wurzel.

Die vorhandenen Aktionen bleiben Einzelreparaturen: „Erneut versuchen“ startet
den ausgewählten Vorgang (bei einer Kette die Wurzel, damit die Nachfolger
danach freigegeben werden), „Änderung verwerfen“ betrifft nur den gewählten
Vorgang, und „Meine Fassung als Kopie sichern“ bleibt die Konfliktauflösung für
Text. Es gibt weiterhin keinen globalen Outbox-Reset. Verwerfen gibt Nachfolger
nach den bestehenden Regeln frei; der Serverstand anderer Notizen und die übrige
Outbox bleiben unverändert.

Geprüft durch `src/features/quick-notes/syncStatus.test.ts` (Art, Alter,
Fehlerklassen, Kettenwurzel) und `QuickNotesSyncStatus.test.tsx` (eine Karte je
Kette, Kettenknopf). Selbsttest-Schritt: `offline-outbox-diagnostics`.

Grenzen: Die Fehlerklasse ist eine heuristische Einordnung des gespeicherten
Fehlertexts, keine erneute Serverdiagnose. Ein unbekannter Fehler bleibt als
„Unbekannt“ sichtbar und kann erneut versucht werden. Die Anzeige ersetzt keine
Konfliktentscheidung beim Text und keine Berechtigungs- oder Datenkorrektur.

### Synchronisations-Telemetrie (Audit QN-20)

Die Sync-Telemetrie nutzt den bestehenden Logging-Kanal `debugConsole` und
schreibt strukturierte Ereignisse mit dem Präfix `[quick-notes:sync-telemetry]`.
Sie ist keine neue Netzwerk- oder Analyse-Abhängigkeit: Ohne aktivierten
Debug-Kanal (`matrix_debug_console=true`) entsteht keine Ausgabe.

Drei Ereignisse werden unterschieden:

- `quick_note.sync_failed` und `quick_note.sync_conflict` nennen Vorgangsart,
  Fehlerklasse, Wiederholbarkeit, Altersstufe, Zahl wartender Vorgänge, Zahl
  blockierter Nachfolger und den Online-Zustand.
- `quick_note.outbox_stalled` nennt die Zahl seit mindestens 15 Minuten
  wartender Vorgänge, die Gesamtzahl wartender Vorgänge, die älteste Altersstufe
  und den Online-Zustand. Unveränderte Stau-Ereignisse werden je
  Repository-Instanz dedupliziert; der 30-Sekunden-Takt erzeugt keine
  Wiederholungsserie.

Nicht enthalten sind Notizinhalte, Titel, Notiz- oder Vorgangs-IDs, Benutzer-
oder Mandantenkennungen, Zeitstempel und rohe Fehlermeldungen. Die Ereignisse
entstehen nur aus den Metadaten des lokalen Ausgangskorbs und werden nicht über
Mandantengrenzen zusammengeführt. Die Feldgrenze ist in
`syncTelemetry.test.ts` und im Selbsttest-Schritt `offline-sync-telemetry`
geprüft; die 15-Minuten-Schwelle liegt als `OUTBOX_STALLED_AFTER_MS` an einer
Stelle.

Grenzen: `debugConsole` ist ein lokales Diagnosewerkzeug, kein zentraler
Telemetrie-Dienst; die Ereignisse werden nicht automatisch an einen Server
übertragen. Die Fehlerklasse bleibt eine Heuristik des gespeicherten
Fehlertexts. Netzwerkfehler, die nicht zu einem gespeicherten Vorgang führen,
werden nicht als eigenes Ereignis erfasst – ein längerer Ausfall erscheint über
den Stau-Hinweis, sobald wartende Vorgänge die Schwelle erreichen.

### Offline-Lebenszyklus im Browser (Audit QN-21)

`e2e/quick-notes-offline.spec.ts` fährt die echte Notizoberfläche gegen ein
Backend-Doppel (`e2e/quick-notes-offline.mock.ts`): keine Instanz, keine
Zugangsdaten, keine Anfrage außerhalb des Browsers. Geprüft werden drei
zusammenhängende Abläufe:

- offline erfassen (Karte meldet „Auf diesem Gerät gespeichert“, der Server kennt
  die Notiz noch nicht), Browserneustart bei weiterhin unterbrochener Verbindung
  (lokale Kopie erscheint), Wiederverbindung (derselbe Vorgang wird mit derselben
  ID übertragen, der Wartestatus verschwindet),
- Textkonflikt mit einem anderen Gerät: der lokale Text bleibt erhalten, das
  Konfliktband erscheint, „Meine Fassung als Kopie sichern“ legt eine eigene
  Notiz an und lässt den Serverstand unverändert,
- fehlgeschlagene Metadatenänderung (Archivieren): „Nicht übertragen“ mit
  „Erneut versuchen“, danach ist die Notiz auf dem Server archiviert.

```sh
npm --prefix e2e ci
npm --prefix e2e exec playwright install --with-deps chromium
npm --prefix e2e test -- --project=quick-notes-offline
```

Der Lauf braucht Chromium samt Systembibliotheken. In CI hängt er als eigener
nicht-blockierender Job `e2e-quick-notes-offline` an der bestehenden
E2E-Kette (wie die übrigen Browserprüfungen); zusätzlich prüft
`npx tsc --noEmit -p e2e/tsconfig.json` die Specs. Der ältere
`verify-quick-notes-browser.mjs` bleibt als schmale Speicher- und
Service-Worker-Prüfung daneben bestehen.
