import { test, expect } from '@playwright/test';
import { mockBackend } from './mock';

test('ustawienia: wybór rodzaju głosu, potem konkretnego głosu', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await mockBackend(page, () => ({}));
  const synth: { provider?: string; voice?: string }[] = [];
  await page.route(/functions\/v1\/tts/, async (r) => {
    const b = r.request().postDataJSON();
    if (b.text) synth.push(b);
    if (b.action === 'voices')
      return r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ voices: [{ id: 'f1', name: 'Giulia', desc: 'female, italian' }, { id: 'f2', name: 'Sara', desc: 'female' }, { id: 'm1', name: 'Marco', desc: 'male, italian' }] }),
      });
    if (b.action === 'usage') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ used: 1200, limit: 30000 }) });
    return r.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
  });
  await page.goto('./');
  await page.getByRole('button', { name: 'Ustawienia', exact: true }).click();
  // najpierw rodzaj głosu, potem lista z głosami tylko tej kategorii
  const select = page.locator('#eleven-voice');
  await expect(page.getByRole('radio', { name: 'Damski' })).toHaveAttribute('aria-checked', 'true');
  await expect(select.locator('option')).toHaveText(['Giulia · female, italian', 'Sara · female']);
  await page.getByRole('radio', { name: 'Męski' }).click();
  await expect(select.locator('option')).toHaveText(['Marco · male, italian']);
  await expect(select).toHaveValue('m1');
  // próbka po wyborze męskiego głosu zamawia nagranie ElevenLabs tym właśnie głosem
  await page.getByRole('button', { name: 'Posłuchaj głosu' }).click();
  await expect.poll(() => synth.some((b) => b.provider === 'eleven' && b.voice === 'm1')).toBe(true);
  // serwer testowy odmawia, więc pod próbką pojawia się powód zamiast cichego przełączenia
  await expect(page.getByText(/Nie udało się pobrać/)).toBeVisible();
  await page.getByRole('radio', { name: 'Damski' }).click();
  await select.selectOption('f2');
  await expect(select).toHaveValue('f2');
  await expect(page.getByText(/1\s?200 \/ 30\s?000 kredytów/)).toBeVisible();
  expect(errors).toEqual([]);
});
