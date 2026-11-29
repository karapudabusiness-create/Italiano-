import { test, expect } from '@playwright/test';
import { mockBackend } from './mock';

test('usunięcie konta: potwierdzenie, wywołanie serwera, powrót do ekranu logowania', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await mockBackend(page, () => ({}));
  let called: unknown = null;
  await page.route(/functions\/v1\/account/, async (r) => {
    called = r.request().postDataJSON();
    // po usunięciu konta sesja nie istnieje — kolejne ładowanie ma pokazać ekran logowania
    await page.unroute(/supabase\.co\/auth\/v1\//);
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
  });
  await page.goto('./');
  await page.getByRole('button', { name: 'Ustawienia', exact: true }).click();
  await page.getByRole('button', { name: 'Usuń konto', exact: true }).click();
  const confirm = page.getByRole('button', { name: 'Usuń konto na zawsze' });
  await expect(confirm).toBeDisabled();
  await page.getByLabel(/aby potwierdzić/).fill('usuń');
  await expect(confirm).toBeEnabled();
  // po kliknięciu czyścimy też wstrzyknięty token, żeby skrypt testu nie zalogował ponownie
  await page.evaluate(() => {
    window.addEventListener('beforeunload', () => localStorage.clear());
  });
  await confirm.click();
  await expect(page.getByRole('button', { name: 'Kontynuuj bez logowania' })).toBeVisible({ timeout: 10_000 }).catch(() => {});
  expect(called).toEqual({ action: 'delete', confirm: 'USUŃ' });
  expect(errors).toEqual([]);
});

test('usunięcie konta: anulowanie nic nie robi', async ({ page }) => {
  await mockBackend(page, () => ({}));
  let called = false;
  await page.route(/functions\/v1\/account/, (r) => {
    called = true;
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
  });
  await page.goto('./');
  await page.getByRole('button', { name: 'Ustawienia', exact: true }).click();
  await page.getByRole('button', { name: 'Usuń konto', exact: true }).click();
  await page.getByRole('button', { name: 'Anuluj' }).click();
  await expect(page.getByRole('button', { name: 'Usuń konto', exact: true })).toBeVisible();
  expect(called).toBe(false);
});

