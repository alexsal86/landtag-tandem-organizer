# Sperrreihenfolge und Deadlock-Schutz bei Entscheidungen

Diese Notiz dokumentiert die Sperrketten der Entscheidungs-Schreibpfade und die
Reihenfolge, die seit `20261202310000_decision_lock_ordering.sql` gilt. Sie ist
die Grundlage für Änderungen an RPCs, Triggern und der Folgeaktionsverarbeitung.

## Befund

Drei echte Deadlock-Kandidaten bestanden vor der Migration:

1. **Share-to-Update-Upgrade bei Stimmen.** `decision_response_record` sperrte
   die Entscheidung `FOR SHARE`. Die Trigger für Phase und Ergebnis aktualisieren
   dieselbe Entscheidung in derselben Transaktion. Zwei parallele Stimmen hielten
   damit je eine Share-Sperre und stiegen beide auf `FOR UPDATE` hoch. Dasselbe
   Upgrade konnte gegen `edit_decision`, `withdraw_decision_response` oder
   `set_decision_status` warten, die die Entscheidung bereits exklusiv hielten.
2. **Rücknahme gegen Stimmänderung.** `withdraw_decision_response` las die
   Entscheidung ohne Sperre. Der interne Pfad sperrt
   `task_decision_vote_effects` vor `tasks`; der Votum-Trigger
   `return_task_ball_after_vote` sperrt `tasks` vor dem Effekt-Upsert. Eine
   gleichzeitige Stimmänderung und Rücknahme konnten dadurch über Kreuz warten.
3. **Folgeaktions-Processor gegen Antwort-Trigger.** Der Processor sperrte den
   Auftrag vor dem Brief. Der Antwort-Trigger hält Entscheidung und Brief und
   ruft danach `decision_follow_up_resolve` auf, das denselben Auftrag
   aktualisiert. Prozessor (`job → letter`) und Trigger
   (`decision → letter → job`) deadlockten. Zusätzlich sperrte
   `process_decision_follow_up_jobs` bis zu 100 Aufträge mit
   `FOR UPDATE SKIP LOCKED`, bevor der erste Processor lief. Bei mehreren
   Entscheidungen mit demselben Brief konnte ein Batch Brief A halten und auf
   Entscheidung B warten, während ein Trigger B hielt und auf Brief A wartete.

## Verbindliche Reihenfolge

| Pfad | Sperrreihenfolge |
| --- | --- |
| `decision_response_record` | Entscheidung → Teilnehmer → Antwort → Aufgabe → Votum-Effekt |
| `withdraw_decision_response` | Entscheidung → Teilnehmer → Aufgabe → Votum-Effekt |
| `edit_decision` / Teilnehmerpfade | Entscheidung → Teilnehmer (nach `user_id`) |
| `set_decision_status`, `decide_decision`, Umsetzung | Entscheidung |
| `record_letter_approval` / Brief-Folge | Entscheidung → Brief → Aufgabe |
| `decision_follow_up_process_job` | Entscheidung → Auftrag → Brief/Aufgabe |
| `process_decision_follow_up_jobs` | alle Kandidaten-Entscheidungen (ID) → deren Briefe (ID) → Aufträge |
| `retry_decision_follow_up` | Entscheidung → Auftrag |

Regeln für neue Pfade:

- Eine Entscheidung wird vor ihren abhängigen Zeilen gesperrt.
- Ein Folgeaktions-Auftrag wird nie vor seiner Entscheidung gesperrt. Der
  Antwort-Trigger hält die Entscheidung, führt die Brief-/Terminaktion aus und
  löst den Auftrag erst danach auf.
- Aufgaben werden vor Votum-Effekten gesperrt, weil der Votum-Trigger in dieser
  Reihenfolge schreibt.
- Der Sammellauf sperrt keine Auftragscharge mehr vorab. Er sperrt alle
  betroffenen Entscheidungen und deren Briefe in ID-Reihenfolge, prüft den
  Auftragsstatus erneut und verarbeitet dann die Aufträge. Damit sind auch
  mehrere Entscheidungen mit demselben Brief abgedeckt.
- Die Entscheidungssperre der Stimme ist exklusiv (`FOR UPDATE`), nicht
  `FOR SHARE`. Die Trigger aktualisieren die Entscheidung ohnehin.

## Selbsttest und echter Parallelitätstest

Die Migration ersetzt nur Funktionskörper; Tabellen, Trigger und Rechte bleiben
unverändert. Sie enthält keinen eigenen Selbsttest, weil ein einzelner
Datenbankaufruf keine parallelen Transaktionen erzeugen kann.

Der echte Mehrverbindungstest liegt in `scripts/test-decision-concurrency.mjs`
und wird über `npm run test:decision-concurrency:db` gestartet. Er braucht eine
wegwerfbare PostgreSQL-Datenbank mit allen Migrationen:

```bash
DECISION_TEST_DATABASE_URL='postgresql://.../test' \
  npm run test:decision-concurrency:db
```

Der Test öffnet mehrere `pg`-Verbindungen und prüft:

1. zwei gleichzeitige Stimmen (kein Share-to-Update-Deadlock, beide Antworten),
2. Antwort-Trigger gegen den Folgeaktions-Processor (Brief freigegeben, genau
   eine Versandaufgabe, Auftrag erledigt),
3. Stimmänderung gegen Rücknahme (keine Deadlock, konsistenter Aufgabenstand).

Er verweigert `NODE_ENV=production`, loggt die Verbindungs-URL nicht und räumt
seinen eigenen Mandanten wieder auf. Ohne `DECISION_TEST_DATABASE_URL` oder ohne
installiertes `pg` endet er mit Exitcode 2, damit ein nicht ausgeführter Lauf
nicht als bestanden gilt.

## Grenzen

- In dieser Arbeitsumgebung steht keine PostgreSQL-Instanz und kein `psql` zur
  Verfügung. Die Migration wurde daher nicht angewendet und der parallele Test
  nicht ausgeführt; geprüft sind Syntax, Extraktion der ersetzten
  Funktionskörper und die statischen Projektchecks.
- Der Test setzt die angewendeten Migrationen und die Supabase-Rollen
  `authenticated`/`service_role` voraus. Fehlen sie, meldet er einen
  Einrichtungsfehler statt eines bestandenen Laufs.
- Die Test-Trigger (`pg_sleep`) werden nur für die Laufzeit des Tests angelegt
  und im `finally` wieder entfernt.
