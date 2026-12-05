import { expect, test } from "@playwright/test";
import { installQuickNotesMock } from "./quick-notes-offline.mock";

/**
 * Browsertests des Offline-Lebenszyklus der Notizen (Audit QN-21).
 *
 * Alles läuft gegen das Backend-Doppel in `quick-notes-offline.mock.ts`: keine
 * echte Instanz, keine Zugangsdaten, kein Dienst außerhalb des Browsers. Geprüft
 * werden echte Offline-Erfassung, Browserneustart, Wiederverbindung,
 * Textkonflikt mit Rettung der eigenen Fassung und ein Metadaten-Wiederholversuch.
 */

test.use({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });

/** Die Erfassung ist eingeklappt und zeigt je nach Entwurf einen der beiden Texte. */
const captureTrigger = (page: import("@playwright/test").Page) =>
  page.getByRole("button", { name: /Notiz erfassen…|Entwurf fortsetzen…/ }).first();

const waitForNotesPage = async (page: import("@playwright/test").Page) => {
  await expect(captureTrigger(page)).toBeVisible({ timeout: 60_000 });
};

const openCapture = async (page: import("@playwright/test").Page) => {
  await captureTrigger(page).click();
  await expect(page.locator('div[contenteditable="true"]').first()).toBeVisible({ timeout: 15_000 });
};

/** Lexical-Editoren reagieren auf Tastatureingaben, nicht auf `fill()`. */
const typeInto = async (page: import("@playwright/test").Page, target: import("@playwright/test").Locator, text: string) => {
  await target.click();
  await page.keyboard.type(text);
};

test("erfasst offline, überlebt den Browserneustart und überträgt nach der Wiederverbindung", async ({ page, context }) => {
  const mock = await installQuickNotesMock(context);
  await page.goto("/notes");
  await waitForNotesPage(page);

  await mock.setOffline(context);
  await openCapture(page);
  const editors = page.locator('div[contenteditable="true"]');
  await typeInto(page, editors.nth(0), "Offline-Notiz");
  await typeInto(page, editors.nth(1), "Im Funkloch erfasst.");
  await page.getByRole("button", { name: /Notiz speichern/ }).click();

  // Lokal bestätigt, aber noch nicht auf dem Server.
  await expect(page.getByText("Auf diesem Gerät gespeichert · Synchronisierung ausstehend").first()).toBeVisible();
  expect(mock.notes.size).toBe(0);

  // Browserneustart: die App startet offline und liest ihre lokale Kopie.
  await page.reload();
  await waitForNotesPage(page);
  await expect(page.getByText("Offline-Notiz").first()).toBeVisible({ timeout: 30_000 });
  expect(mock.notes.size).toBe(0);

  // Wiederverbindung: derselbe Vorgang wird mit derselben ID übertragen.
  await mock.setOnline(context);
  await expect.poll(() => mock.notes.size, { timeout: 30_000 }).toBe(1);
  const [stored] = [...mock.notes.values()];
  expect(stored?.title).toBe("Offline-Notiz");
  expect(stored?.content).toContain("Im Funkloch erfasst.");
  await expect(page.getByText("Auf diesem Gerät gespeichert · Synchronisierung ausstehend")).toHaveCount(0, { timeout: 30_000 });
});

test("zeigt einen Textkonflikt und sichert die eigene Fassung als Kopie", async ({ page, context }) => {
  const mock = await installQuickNotesMock(context);
  const serverNote = mock.seedNote({ title: "Serverfassung", content: "<p>Erster Stand</p>", revision: 1 });
  await page.goto("/notes");
  await waitForNotesPage(page);
  const card = page.locator("[data-note-card]").filter({ hasText: "Serverfassung" });
  await expect(card).toBeVisible({ timeout: 30_000 });

  // Ein anderes Gerät schreibt zuerst; der eigene Speichervorgang läuft ins Leere.
  mock.flags.conflictOnNextEdit = true;
  await card.getByRole("button", { name: "Bearbeiten" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await typeInto(page, dialog.locator('div[contenteditable="true"]').nth(1), " – meine Fassung");
  await dialog.getByRole("button", { name: "Speichern", exact: true }).click();

  await expect(page.getByText(/Konflikt:/).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Der Text wurde an anderer Stelle geändert.", { exact: false }).first()).toBeVisible();

  // Rettung: die lokale Fassung wird eine eigene Notiz, der Serverstand bleibt.
  await page.getByRole("button", { name: "Meine Fassung als Kopie sichern" }).click();
  await expect.poll(() => mock.notes.size, { timeout: 30_000 }).toBe(2);
  const original = mock.notes.get(serverNote.id);
  const copy = [...mock.notes.values()].find(note => note.id !== serverNote.id);
  expect(original?.content).toContain("Fassung eines anderen Geräts");
  expect(copy?.content).toContain("meine Fassung");
});

test("wiederholt eine fehlgeschlagene Metadatenänderung erfolgreich", async ({ page, context }) => {
  const mock = await installQuickNotesMock(context);
  const note = mock.seedNote({ title: "Zu archivieren", content: "<p>Text</p>", revision: 0 });
  await page.goto("/notes");
  await waitForNotesPage(page);
  const card = page.locator("[data-note-card]").filter({ hasText: "Zu archivieren" });
  await expect(card).toBeVisible({ timeout: 30_000 });

  mock.flags.failPatch = 1;
  await card.getByRole("button", { name: "Archivieren" }).click();

  await expect(page.getByText(/Nicht übertragen:/).first()).toBeVisible({ timeout: 30_000 });
  expect(mock.notes.get(note.id)?.is_archived).toBe(false);

  await page.getByRole("button", { name: "Erneut versuchen" }).click();

  await expect.poll(() => mock.notes.get(note.id)?.is_archived, { timeout: 30_000 }).toBe(true);
  await expect(page.getByText(/Nicht übertragen:/)).toHaveCount(0, { timeout: 30_000 });
  await expect(card).toHaveCount(0);
});
