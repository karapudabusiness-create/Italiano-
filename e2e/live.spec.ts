import { test, expect } from '@playwright/test';
import { mockBackend } from './mock';

// Rozmowa na żywo z podstawionym backendem: sesja logowania, strumień AI i ocena są udawane.

test('rozmowa na żywo: sytuacja, strumień odpowiedzi, poprawka i ocena', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await mockBackend(page, (body) => {
    if (body.stream) return 'Certo! Il treno per Firenze parte alle dieci. Vuole un biglietto di andata e ritorno?';
    const last = body.messages[body.messages.length - 1].content;
    if (last.includes('Wymyśl krótką sytuację'))
      return { title: 'Kasa na Termini', situation_pl: 'Jesteś w kasie na dworcu.', goal_pl: 'Kup bilet do Florencji.', role: 'kasjer', opening_it: 'Buongiorno! Dove deve andare oggi?', twist: 'pociąg jest opóźniony' };
    if (last.includes('Wypowiedź ucznia')) return { ok: false, corrected: 'Vorrei un biglietto per Firenze.', explain: 'Po włosku „biglietto”.', tags: ['słownictwo'] };
    return { score: 7, goal_done: true, good: 'Jasno.', work: 'Rodzajniki.', words: [{ it: 'il binario', pl: 'peron', es: 'el andén' }] };
  });
  await page.goto('./');
  await page.getByRole('button', { name: 'AI', exact: true }).click();
  await page.getByRole('button', { name: /Rozmowa na żywo/ }).click();
  await expect(page.getByText('Kasa na Termini')).toBeVisible();
  await page.getByRole('button', { name: 'Zaczynamy' }).click();
  await expect(page.getByText('Buongiorno! Dove deve andare oggi?')).toBeVisible();
  await page.getByPlaceholder('…albo napisz').fill('Vorrei un bilieto per Firenze');
  await page.getByRole('button', { name: 'Wyślij' }).click();
  await expect(page.getByText(/Il treno per Firenze parte alle dieci/)).toBeVisible();
  await expect(page.getByText('Vorrei un biglietto per Firenze.')).toBeVisible(); // poprawka
  await page.getByRole('button', { name: 'Zakończ i oceń' }).click();
  await expect(page.getByText('7/10')).toBeVisible();
  await expect(page.getByText('il binario')).toBeVisible();
  expect(errors).toEqual([]);
});
