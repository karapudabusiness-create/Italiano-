import { test, expect } from '@playwright/test';
import { mockBackend } from './mock';

const STATS = {
  generated_at: new Date().toISOString(),
  totals: { accounts: 3, signups7: 2, active7: 2, active30: 3, minutes7: 145, answers7: 320, accuracy7: 0.87, ai7: 41, push: 1 },
  daily: Array.from({ length: 14 }, (_, i) => {
    const d = new Date(Date.now() - (13 - i) * 86_400_000);
    return { day: d.toISOString().slice(0, 10), active: i % 3, minutes: i * 5, signups: i === 13 ? 1 : 0 };
  }),
  users: [
    { email: 'karapuda.business@gmail.com', provider: 'google', created_at: new Date().toISOString(), last_sign_in_at: new Date().toISOString(), introduced: 120, known: 64, last_test: 0.8, last_active: new Date().toISOString().slice(0, 10), minutes7: 120, minutes_total: 300, days7: 5, ai7: 30, push: true },
    { email: 'kolega@example.com', provider: 'email', created_at: new Date().toISOString(), last_sign_in_at: null, introduced: 8, known: 0, last_test: null, last_active: null, minutes7: 0, minutes_total: 0, days7: 0, ai7: 0, push: false },
  ],
};

test('administrator widzi kartę panelu i statystyki', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await mockBackend(page, () => ({}));
  await page.route(/rest\/v1\/rpc\/is_admin/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: 'true' }));
  await page.route(/rest\/v1\/rpc\/admin_stats/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(STATS) }));
  const days = Array.from({ length: 14 }, (_, i) => ({ day: new Date(Date.now() - (13 - i) * 86_400_000).toISOString().slice(0, 10), visitors: i % 4, opens: i % 6 }));
  await page.route(/rest\/v1\/rpc\/admin_visits/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ today: 3, visitors7: 9, visitors30: 21, opens7: 40, guests7: 2, daily: days }) }));
  await page.goto('./');
  await page.getByRole('button', { name: 'Ustawienia', exact: true }).click();
  await page.getByRole('button', { name: 'Otwórz panel administratora' }).click();
  await expect(page.getByRole('heading', { name: 'Pannello' })).toBeVisible();
  await expect(page.getByText('Odwiedziny · unikalne urządzenia')).toBeVisible();
  await expect(page.getByText('otwarć w 7 dni')).toBeVisible();
  await expect(page.getByText('kont (+2 w 7 dni)')).toBeVisible();
  await expect(page.getByText('kolega@example.com')).toBeVisible();
  await page.getByPlaceholder('Szukaj po e-mailu').fill('kolega');
  await expect(page.getByText('karapuda.business@gmail.com')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('zwykły użytkownik nie widzi panelu, a wejście bezpośrednie kończy się odmową', async ({ page }) => {
  await mockBackend(page, () => ({}));
  await page.route(/rest\/v1\/rpc\/is_admin/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: 'false' }));
  await page.route(/rest\/v1\/rpc\/admin_stats/, (r) => r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: '42501', message: 'forbidden' }) }));
  await page.goto('./');
  await page.getByRole('button', { name: 'Ustawienia', exact: true }).click();
  await expect(page.getByText('Konto', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Otwórz panel administratora' })).toHaveCount(0);
  await page.goto('./#admin');
  await page.reload();
  await expect(page.getByText('Brak dostępu.')).toBeVisible();
  await expect(page.getByText('kolega@example.com')).toHaveCount(0);
});
