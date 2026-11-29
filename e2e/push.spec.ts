import { test, expect } from '@playwright/test';
import { mockBackend } from './mock';

// telefon jeszcze nie pytał o powiadomienia (w części przeglądarek testowych domyślnie są zablokowane)
test.use({ permissions: ['notifications'] });

test('okienko przypomnień po zalogowaniu: blokuje tło, „Nie teraz” chowa je na tydzień', async ({ page }) => {
  await mockBackend(page, () => ({}));
  // ten test sprawdza okienko: zdejmujemy domyślne „odłożone”
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('pushTest')) {
      localStorage.removeItem('italiano.push.dismissed');
      sessionStorage.setItem('pushTest', '1');
    }
  });
  await page.goto('./');
  // przeglądarka bez obsługi powiadomień (np. część środowisk CI) nie pokazuje okienka — tak samo jak telefon bez push
  const supported = await page.evaluate(() => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && Notification.permission !== 'denied');
  test.skip(!supported, 'brak obsługi powiadomień w tej przeglądarce');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Włączyć przypomnienia?' })).toBeVisible();
  for (const t of ['Rano', 'W ciągu dnia', 'Po południu', 'Wieczorem']) await expect(dialog.getByText(t, { exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/locked/);
  // na ekranie Dziś nie ma już osobnej karty przypomnień
  await expect(page.locator('.push-prompt')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Nie teraz' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveClass(/locked/);
  const until = await page.evaluate(() => Number(localStorage.getItem('italiano.push.dismissed')));
  expect(until - Date.now()).toBeGreaterThan(6 * 864e5);
  // po ponownym otwarciu okienko się nie pokazuje
  await page.reload();
  await page.waitForTimeout(1500);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
