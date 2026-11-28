import { test, expect } from '@playwright/test';
import { mockBackend } from './mock';

test('pisanie: zadanie, ocena i poprawki', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await mockBackend(page, (b) => {
    const last = b.messages[b.messages.length - 1].content;
    if (last.includes('zadanie pisemne')) return { task_pl: 'Opisz swój wczorajszy dzień.', example_start: 'Ieri mi sono svegliato' };
    return { score: 8, corrected: 'Ieri sono andato al mare.', errors: [{ wrong: 'ho andato', right: 'sono andato', explain: 'andare łączy się z essere', tag: 'odmiana' }], comment: 'Dobrze!' };
  });
  await page.goto('./');
  await page.getByRole('button', { name: 'AI', exact: true }).click();
  await page.getByRole('button', { name: /^Pisanie/ }).click();
  await expect(page.getByText('Opisz swój wczorajszy dzień.')).toBeVisible();
  await page.locator('textarea').fill('Ieri ho andato al mare con i miei amici e abbiamo mangiato una pizza.');
  await page.getByRole('button', { name: 'Sprawdź tekst' }).click();
  await expect(page.getByText('8/10')).toBeVisible();
  await expect(page.getByText('sono andato', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('pisanie: błąd AI pokazuje komunikat i przycisk ponowienia', async ({ page }) => {
  await mockBackend(page, () => ({}));
  await page.goto('./');
  await page.getByRole('button', { name: 'AI', exact: true }).click();
  await page.getByRole('button', { name: /^Pisanie/ }).click();
  await expect(page.getByText('AI nie podało zadania. Spróbuj ponownie.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Spróbuj ponownie' })).toBeVisible();
});

test('słuchanie: dialog i pytania', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await mockBackend(page, () => ({
    title: 'W kawiarni',
    lines: [
      { who: 'A', it: 'Buongiorno, un caffè?', pl: 'Dzień dobry, kawa?' },
      { who: 'B', it: 'Sì, grazie.', pl: 'Tak, dziękuję.' },
    ],
    questions: [{ q: 'Co zamawia B?', options: ['Kawę', 'Herbatę', 'Wodę'], answer: 0 }],
    words: [{ it: 'il caffè', pl: 'kawa' }],
  }));
  await page.goto('./');
  await page.getByRole('button', { name: 'AI', exact: true }).click();
  await page.getByRole('button', { name: /^Słuchanie/ }).click();
  await expect(page.getByText('W kawiarni')).toBeVisible();
  await page.getByRole('button', { name: 'Kawę' }).click();
  expect(errors).toEqual([]);
});
