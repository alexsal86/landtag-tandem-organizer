import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '../tests/database/node_modules/@electric-sql/pglite/dist/index.js';

// Prüft die Datenbankseite der gemeinsamen Tageszählung gegen dasselbe Fixture,
// das die App in src/features/timetracking/vacationBalance.test.ts verwendet.
const fixture = JSON.parse(
  await readFile(new URL('../src/features/timetracking/__fixtures__/vacationScenario.json', import.meta.url), 'utf8'),
);
const migration = await readFile(
  new URL('../supabase/migrations/20261201180000_shared_vacation_day_counting.sql', import.meta.url),
  'utf8',
);
const expiryMigration = await readFile(
  new URL('../supabase/migrations/20261201193000_carry_over_expiry_parity.sql', import.meta.url),
  'utf8',
);
const tenantMigration = await readFile(
  new URL('../supabase/migrations/20261201210000_leave_workday_tenant.sql', import.meta.url),
  'utf8',
);

const db = new PGlite();
const q = async (sql, args = []) => (await db.query(sql, args)).rows;

const user = '11111111-1111-4111-8111-111111111111';
const admin = '22222222-2222-4222-8222-222222222222';
const tenant = '33333333-3333-4333-8333-333333333333';
const tenantB = '55555555-5555-4555-8555-555555555555';

try {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE TYPE public.leave_status AS ENUM ('pending','approved','rejected','cancel_requested','cancelled');
    CREATE TYPE public.leave_type AS ENUM ('vacation','sick','medical','overtime_reduction','other');
    CREATE TABLE public.user_tenant_memberships(tenant_id uuid, user_id uuid, role text, is_active boolean NOT NULL DEFAULT true);
    CREATE TABLE public.employee_settings(
      user_id uuid PRIMARY KEY,
      workdays boolean[] NOT NULL DEFAULT ARRAY[true,true,true,true,true,false,false],
      annual_vacation_days integer NOT NULL DEFAULT 30,
      carry_over_days integer NOT NULL DEFAULT 0,
      carry_over_expires_at date,
      admin_id uuid,
      employment_start_date date,
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.leave_requests(
      id uuid PRIMARY KEY,
      user_id uuid NOT NULL,
      type public.leave_type NOT NULL,
      status public.leave_status NOT NULL DEFAULT 'pending',
      start_date date NOT NULL,
      end_date date NOT NULL
    );
    CREATE TABLE public.public_holidays(holiday_date date NOT NULL, name text, tenant_id uuid NOT NULL);
    CREATE TABLE public.employee_yearly_stats(
      user_id uuid,
      year integer,
      annual_vacation_days integer NOT NULL DEFAULT 0,
      used_vacation_days integer NOT NULL DEFAULT 0,
      carry_over_days integer NOT NULL DEFAULT 0,
      sick_days_count integer NOT NULL DEFAULT 0,
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, year)
    );
    CREATE TABLE public.sick_days(user_id uuid, sick_date date);
    CREATE TABLE public.vacation_history(
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL, year integer NOT NULL,
      annual_entitlement integer NOT NULL DEFAULT 0,
      carry_over_from_previous integer DEFAULT 0,
      total_taken integer DEFAULT 0,
      carry_over_to_next integer DEFAULT 0,
      expired_days integer NOT NULL DEFAULT 0,
      notes text,
      created_at timestamptz DEFAULT now(),
      updated_at timestamptz DEFAULT now(),
      UNIQUE (user_id, year)
    );
    INSERT INTO public.user_tenant_memberships VALUES ('${tenant}','${user}','mitarbeiter',true),('${tenant}','${admin}','abgeordneter',true);
    INSERT INTO public.employee_settings(user_id, workdays, annual_vacation_days, carry_over_days, admin_id, employment_start_date)
      VALUES ('${user}', ARRAY[${fixture.workdays.map(Boolean).join(',')}], ${fixture.annualVacationDays}, ${fixture.carryOverDays}, '${admin}', '${fixture.employmentStartDate}');
  `);

  await db.exec(migration);
  await db.exec(expiryMigration);
  await db.exec(tenantMigration);

  for (const [index, holiday] of fixture.holidays.entries()) {
    await q('INSERT INTO public.public_holidays(holiday_date, name, tenant_id) VALUES ($1,$2,$3)', [
      holiday, `Feiertag ${index}`, tenant,
    ]);
  }
  for (const leave of fixture.leaves) {
    await q('INSERT INTO public.leave_requests(id, user_id, type, status, start_date, end_date) VALUES ($1,$2,$3,$4,$5,$6)', [
      crypto.randomUUID(), user, leave.type, leave.status, leave.start_date, leave.end_date,
    ]);
  }

  // 1. Tageszählung selbst
  for (const leave of fixture.leaves) {
    const [{ days }] = await q('SELECT public.leave_workdays($1,$2,$3,$4) AS days', [tenant, user, leave.start_date, leave.end_date]);
    assert.equal(days, fixture.expected.leaveDays[leave.id], `Tage für ${leave.id}`);
  }

  const [{ counted: counted2026 }] = await q('SELECT public.leave_counted_days_in_year($1,$2,$3) AS counted', [tenant, user, fixture.year]);
  const [{ counted: counted2027 }] = await q('SELECT public.leave_counted_days_in_year($1,$2,$3) AS counted', [tenant, user, fixture.nextYear]);
  assert.equal(counted2026, fixture.expected.countedDays2026, 'verbrauchte Tage 2026');
  assert.equal(counted2027, fixture.expected.countedDays2027, 'verbrauchte Tage 2027');

  // 2. Jahresstatistik und übertragener Resturlaub stammen aus derselben Zahl
  await q('SELECT public.generate_yearly_stats_for_year($1,$2)', [tenant, fixture.year]);
  const [stats] = await q('SELECT annual_vacation_days, used_vacation_days FROM public.employee_yearly_stats WHERE user_id=$1 AND year=$2', [user, fixture.year]);
  const [settings] = await q('SELECT carry_over_days FROM public.employee_settings WHERE user_id=$1', [user]);
  assert.equal(stats.used_vacation_days, fixture.expected.statisticsUsedVacationDays2026, 'Statistik');
  assert.equal(stats.used_vacation_days, counted2026, 'Statistik = Tageszählung');
  assert.equal(settings.carry_over_days, fixture.expected.carryOverTo2027, 'übertragener Resturlaub');
  assert.equal(
    stats.annual_vacation_days - stats.used_vacation_days,
    settings.carry_over_days,
    'Resturlaub = Anspruch - Statistik',
  );

  // 3. Konto-Zahl des Fixtures (App) entspricht Statistik und Übertrag
  assert.equal(counted2026, fixture.annualVacationDays - fixture.expected.remaining2026, 'Konto: verbraucht = Anspruch - verbleibend');
  assert.equal(fixture.expected.remaining2026 + counted2026, fixture.annualVacationDays);
  assert.equal(fixture.expected.carryOverTo2027, fixture.expected.remaining2026);

  // 4. Laufende Statistik des aktuellen Jahres nutzt dieselbe Zählung
  await q('UPDATE public.employee_settings SET carry_over_days=0 WHERE user_id=$1', [user]);
  await q('SELECT public.generate_current_year_stats($1)', [tenant]);
  const [current] = await q('SELECT used_vacation_days FROM public.employee_yearly_stats WHERE user_id=$1 AND year=$2', [user, new Date().getFullYear()]);
  const expectedCurrent = new Date().getFullYear() === fixture.year ? counted2026 : 0;
  assert.equal(current.used_vacation_days, expectedCurrent, 'laufende Jahresstatistik');

  // 5. Resturlaub verfällt am 31.03.: Konto, Statistik und Übertrag zeigen
  //    danach dieselbe Zahl (0), der Verfall bleibt als Zahl erhalten.
  const expiry = fixture.carryOverExpiry;
  const expiringUser = '44444444-4444-4444-8444-444444444444';
  await q('INSERT INTO public.user_tenant_memberships VALUES ($1,$2,$3,true)', [tenant, expiringUser, 'mitarbeiter']);
  await q(`INSERT INTO public.employee_settings(user_id, workdays, annual_vacation_days, carry_over_days, admin_id, employment_start_date)
           VALUES ($1, ARRAY[${fixture.workdays.map(Boolean).join(',')}], $2, $3, $4, '${fixture.employmentStartDate}')`,
    [expiringUser, expiry.annualVacationDays, expiry.carryOverDays, admin]);
  for (const leave of expiry.leaves) {
    await q('INSERT INTO public.leave_requests(id, user_id, type, status, start_date, end_date) VALUES ($1,$2,$3,$4,$5,$6)', [
      crypto.randomUUID(), expiringUser, 'vacation', leave.status, leave.start_date, leave.end_date,
    ]);
  }

  const [{ counted: expiryTaken }] = await q('SELECT public.leave_counted_days_in_year($1,$2,$3) AS counted', [tenant, expiringUser, expiry.year]);
  assert.equal(expiryTaken, expiry.expected.taken, 'Konto: verbrauchte Tage im Verfallsfall');

  const [expiryDate] = await q('SELECT public.leave_carry_over_expiry($1,$2) AS expiry', [expiringUser, expiry.year]);
  assert.equal(new Date(expiryDate.expiry).toISOString().slice(0, 10), '2026-03-31', 'Stichtag ist der 31.03.');
  const [{ days: validOnCutoff }] = await q('SELECT public.leave_carry_over_valid_days($1,$2,$3) AS days', [
    expiringUser, expiry.year, expiry.cutoff.lastValidDay,
  ]);
  const [{ days: validAfterCutoff }] = await q('SELECT public.leave_carry_over_valid_days($1,$2,$3) AS days', [
    expiringUser, expiry.year, expiry.cutoff.firstExpiredDay,
  ]);
  const [{ days: expiredAfterCutoff }] = await q('SELECT public.leave_carry_over_expired_days($1,$2,$3) AS days', [
    expiringUser, expiry.year, expiry.cutoff.firstExpiredDay,
  ]);
  assert.equal(validOnCutoff, expiry.expected.validOnLastValidDay, 'am 31.03. gilt der Resturlaub noch');
  assert.equal(validAfterCutoff, expiry.expected.validAfterCutoff, 'ab 01.04. ist er verfallen');
  assert.equal(expiredAfterCutoff, expiry.expected.expiredAfterCutoff, 'verfallene Tage bleiben benannt');

  // Statistik und Übertrag schreiben dieselbe gültige Zahl.
  await q('SELECT public.generate_current_year_stats($1)', [tenant]);
  const [expiringStats] = await q(
    'SELECT annual_vacation_days, used_vacation_days, carry_over_days, carry_over_expired_days FROM public.employee_yearly_stats WHERE user_id=$1 AND year=$2',
    [expiringUser, expiry.year],
  );
  assert.equal(expiringStats.used_vacation_days, expiryTaken, 'Statistik nutzt die gemeinsame Tageszählung');
  assert.equal(expiringStats.carry_over_days, expiry.expected.statisticsCarryOverAfterCutoff, 'Statistik zeigt keinen gültigen Übertrag');
  assert.equal(expiringStats.carry_over_expired_days, expiry.expected.expiredAfterCutoff, 'Statistik weist den Verfall aus');
  assert.equal(expiringStats.carry_over_days, validAfterCutoff, 'Statistik = Konto');

  // Der Verfallslauf räumt Übertrag, Historie und Statistik konsistent auf.
  await q('SELECT public.expire_carry_over_vacation($1)', [tenant]);
  const [afterExpiry] = await q('SELECT carry_over_days, carry_over_expires_at FROM public.employee_settings WHERE user_id=$1', [expiringUser]);
  const [afterExpiryStats] = await q(
    'SELECT carry_over_days, carry_over_expired_days FROM public.employee_yearly_stats WHERE user_id=$1 AND year=$2',
    [expiringUser, expiry.year],
  );
  const [history] = await q('SELECT year, expired_days FROM public.vacation_history WHERE user_id=$1', [expiringUser]);
  assert.equal(afterExpiry.carry_over_days, 0, 'Übertrag ist nach dem Lauf 0');
  assert.equal(afterExpiry.carry_over_expires_at, null, 'Stichtag ist abgeräumt');
  assert.equal(afterExpiryStats.carry_over_days, 0, 'Statistik bleibt 0');
  assert.equal(afterExpiryStats.carry_over_expired_days, expiry.expected.expiredAfterCutoff, 'Verfall wird nicht doppelt gezählt');
  assert.equal(history.year, expiry.year - 1, 'Historie bucht das Vorjahr');
  assert.equal(history.expired_days, expiry.expected.expiredAfterCutoff, 'Historie hält die verfallenen Tage fest');

  // Ein administrativer Lauf rührt gültigen Resturlaub nicht an.
  await q('UPDATE public.employee_settings SET carry_over_days=$1, carry_over_expires_at=$2 WHERE user_id=$3', [
    expiry.carryOverDays, '2099-03-31', expiringUser,
  ]);
  await q('SELECT public.execute_expire_carry_over($1)', [tenant]);
  const [{ carry_over_days: stillValid }] = await q('SELECT carry_over_days FROM public.employee_settings WHERE user_id=$1', [expiringUser]);
  assert.equal(stillValid, expiry.carryOverDays, 'noch gültiger Resturlaub bleibt erhalten');

  // 6. Der Mandant ist explizit: Ein Feiertag im zweiten Büro verändert die
  //    Zählung dieses Büros, nicht die des ersten.
  await q('INSERT INTO public.user_tenant_memberships VALUES ($1,$2,$3,true)', [tenantB, user, 'mitarbeiter']);
  await q('INSERT INTO public.public_holidays(holiday_date, name, tenant_id) VALUES ($1,$2,$3)', [
    '2026-12-23', 'Feiertag im zweiten Büro', tenantB,
  ]);
  await q('INSERT INTO public.public_holidays(holiday_date, name, tenant_id) VALUES ($1,$2,$3)', [
    '2026-12-28', 'Zweiter Feiertag im zweiten Büro', tenantB,
  ]);

  const [{ days: daysA }] = await q('SELECT public.leave_workdays($1,$2,$3,$4) AS days', [tenant, user, '2026-12-21', '2026-12-31']);
  const [{ days: daysB }] = await q('SELECT public.leave_workdays($1,$2,$3,$4) AS days', [tenantB, user, '2026-12-21', '2026-12-31']);
  assert.equal(daysA, fixture.expected.leaveDays.weihnachten, 'erstes Büro zählt wie das Fixture');
  // A: 21., 23., 28., 30.12.; B: 21., 25., 30.12. (25.12. ist dort kein Feiertag).
  assert.equal(daysA, 4, 'erstes Büro: vier Arbeitstage');
  assert.equal(daysB, 3, 'zweites Büro: drei Arbeitstage');

  const [{ is_workday: workdayA }] = await q('SELECT public.is_leave_workday($1,$2,$3) AS is_workday', [tenant, user, '2026-12-23']);
  const [{ is_workday: workdayB }] = await q('SELECT public.is_leave_workday($1,$2,$3) AS is_workday', [tenantB, user, '2026-12-23']);
  assert.equal(workdayA, true, '23.12. ist im ersten Büro Arbeitstag');
  assert.equal(workdayB, false, '23.12. ist im zweiten Büro Feiertag');
  const [{ is_workday: christmasA }] = await q('SELECT public.is_leave_workday($1,$2,$3) AS is_workday', [tenant, user, '2026-12-25']);
  const [{ is_workday: christmasB }] = await q('SELECT public.is_leave_workday($1,$2,$3) AS is_workday', [tenantB, user, '2026-12-25']);
  assert.equal(christmasA, false, '25.12. ist im ersten Büro Feiertag');
  assert.equal(christmasB, true, '25.12. ist im zweiten Büro Arbeitstag');

  // 01.01.2027 ist nur im ersten Büro Feiertag.
  const [{ counted: counted2027B }] = await q('SELECT public.leave_counted_days_in_year($1,$2,$3) AS counted', [tenantB, user, fixture.nextYear]);
  assert.equal(counted2027B, counted2027 + 1, 'Jahreszählung folgt dem übergebenen Mandanten');
  const [{ counted: counted2026B }] = await q('SELECT public.leave_counted_days_in_year($1,$2,$3) AS counted', [tenantB, user, fixture.year]);
  assert.equal(counted2026B, counted2026 - 1, 'Jahreszählung folgt dem übergebenen Mandanten');

  // Kein Mandant ist ein Fehler, kein stiller Rückfall auf eine Mitgliedschaft.
  await assert.rejects(
    () => q('SELECT public.is_leave_workday($1,$2,$3)', [null, user, '2026-12-23']),
    /Mandant fehlt/,
    'ohne Mandant wird nicht geraten',
  );

  console.log('Urlaubstageszählung OK: Statistik, Resturlaub und Konto zeigen dieselbe Zahl – auch nach dem Verfall am 31.03.');
} finally {
  await db.close();
}
