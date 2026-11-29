import { test, expect } from '@playwright/test';
import { mockBackend } from './mock';

test('przegląd tygodnia na ekranie Dziś i mini egzamin do kamienia milowego', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const ITEMS = [
    ['Dzień dobry', 'buongiorno'],
    ['Dziękuję', 'grazie'],
    ['Proszę', 'prego'],
    ['Tak', 'sì'],
    ['Nie', 'no'],
    ['Do widzenia', 'arrivederci'],
  ];
  await mockBackend(page, (b) => (b.messages[0].content.includes('mini egzamin') ? { items: ITEMS.map(([pl, it]) => ({ pl, it, alt: [], why: 'x' })) } : {}));
  // plan z przeglądem i kamieniem milowym na dziś
  await page.addInitScript(() => {
    const p = JSON.parse(localStorage.getItem('italiano.progress.v1')!);
    const today = new Date().toISOString().slice(0, 10);
    p.plan.milestones = [{ title: 'Przywitasz się i podziękujesz', by: today }];
    p.plan.reviews = [{ at: Date.now(), summary: 'Dobry tydzień, mniej literówek.', changes: ['Dokładam lekcję o przyimkach'] }];
    p.plan.reviewedAt = Date.now();
    localStorage.setItem('italiano.progress.v1', JSON.stringify(p));
  });
  await page.goto('./');
  await expect(page.getByText('Przegląd tygodnia')).toBeVisible();
  await expect(page.getByText('Dokładam lekcję o przyimkach')).toBeVisible();
  await page.getByRole('button', { name: 'Rozumiem' }).click();
  await expect(page.getByText('Przegląd tygodnia')).toHaveCount(0);

  await page.getByRole('button', { name: 'Czas na mini egzamin' }).click();
  for (let i = 0; i < 20 && !(await page.getByText('Kamień milowy zaliczony.').isVisible().catch(() => false)); i++) {
    const prompt = await page.locator('.sess h2').first().textContent();
    const pair = ITEMS.find(([pl]) => prompt?.includes(pl));
    await page.getByRole('textbox').fill(pair ? pair[1] : 'x');
    await page.getByRole('button', { name: 'Sprawdź' }).click();
    await page.getByRole('button', { name: /Dalej|Zakończ/ }).click();
  }
  await expect(page.getByText('Kamień milowy zaliczony.')).toBeVisible();
  await page.getByRole('button', { name: 'Gotowe' }).click();
  await expect(page.getByText(/zaliczony 100%/)).toBeVisible();
  expect(errors).toEqual([]);
});

test('przegląd tygodnia na żądanie: okno z postępem, potem wynik', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await mockBackend(page, async (b) => {
    if (!b.messages[0].content.includes('Cotygodniowy przegląd')) return {};
    await new Promise((r) => setTimeout(r, 1500));
    return { summary: 'Solidny tydzień, popracujemy nad rodzajnikami.', changes: ['Dokładam lekcję o rodzajnikach'], upcoming: [] };
  });
  await page.goto('./');
  await page.getByRole('button', { name: 'Ustawienia', exact: true }).click();
  await page.getByRole('button', { name: 'Zrób przegląd tygodnia teraz' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('AI analizuje odpowiedzi i błędy')).toBeVisible();
  await expect(dialog.locator('.empty-spinner')).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Przegląd gotowy' })).toBeVisible({ timeout: 10_000 });
  await expect(dialog.getByText('Dokładam lekcję o rodzajnikach')).toBeVisible();
  await dialog.getByRole('button', { name: 'Zamknij' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('okno przeglądu blokuje przewijanie strony pod spodem', async ({ page }) => {
  await mockBackend(page, async () => {
    await new Promise((r) => setTimeout(r, 4000));
    return {};
  });
  await page.goto('./');
  await page.getByRole('button', { name: 'Ustawienia', exact: true }).click();
  await page.getByRole('button', { name: 'Zrób przegląd tygodnia teraz' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  const before = await page.evaluate(() => window.scrollY);
  await page.mouse.wheel(0, 800);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
});

test('ustawienia pokazują dzienne limity dopasowane do czasu nauki', async ({ page }) => {
  await mockBackend(page, () => ({}));
  await page.goto('./');
  await page.getByRole('button', { name: 'Ustawienia', exact: true }).click();
  await expect(page.getByText('Dzienne limity dopasowane do 60 min nauki dziennie:')).toBeVisible();
  await expect(page.locator('.limit-row').filter({ hasText: 'AI' })).toContainText('25%');
  await expect(page.locator('.limit-row').filter({ hasText: 'Naturalny głos' })).toContainText('94%');
});
