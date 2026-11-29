import { test, expect } from '@playwright/test';
import { mockBackend } from './mock';

test('formularz startowy: pytania po kolei, plan od AI, potem panel nauki', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let planPrompt = '';
  await mockBackend(
    page,
    (b) => {
      if (b.system?.includes('metodykiem')) {
        planPrompt = b.messages[0].content;
        return { summary: 'Skupimy się na rozmowach w pracy.', note: 'Uczennica pracuje z Włochami.', milestones: [{ title: 'Przedstawisz się na spotkaniu', by: '2027-03-01' }], scenarios: ['spotkanie z klientem w Mediolanie'] };
      }
      return {};
    },
    { profile: false },
  );
  await page.goto('./');
  const next = page.getByRole('button', { name: 'Dalej' });

  await expect(page.getByText('Pytanie 1 z 8')).toBeVisible();
  await expect(next).toBeDisabled();
  await page.getByLabel('Imię').fill('Ola');
  await next.click();

  await expect(page.getByText('Pytanie 2 z 8')).toBeVisible();
  await expect(next).toBeDisabled();
  await page.getByRole('button', { name: 'Praca' }).click();
  await next.click();

  await page.getByLabel('Twój opis').fill('Pracuję z klientami z Mediolanu i chcę rozmawiać z nimi na spotkaniach.');
  await next.click();

  await expect(page.getByText('Pytanie 4 z 8')).toBeVisible();
  await page.getByRole('radio', { name: /Tak, mam konkretny etap/ }).click();
  await next.click();
  // 4a pojawia się tylko po „Tak”
  await expect(page.getByRole('heading', { name: 'Jaki etap i do kiedy?' })).toBeVisible();
  await expect(page.getByText('Pytanie 4 z 8')).toBeVisible();
  await page.getByRole('radio', { name: /Samodzielność w rozmowie/ }).click();
  await expect(next).toBeDisabled();
  await page.getByLabel('Do kiedy?').fill('2027-09-01');
  await next.click();

  await expect(page.getByText('Pytanie 5 z 8')).toBeVisible();
  await page.getByRole('radio', { name: /Zero/ }).click();
  await next.click();

  await page.getByRole('button', { name: 'Angielski' }).click();
  await expect(next).toBeDisabled(); // poziom języka jest wymagany
  await page.getByLabel('Poziom: Angielski').selectOption('B2');
  await next.click();

  await page.getByRole('radio', { name: /30 minut/ }).click();
  await next.click();

  await expect(page.getByText('Pytanie 8 z 8')).toBeVisible();
  for (const f of ['Mówienie', 'Rozumienie ze słuchu', 'Czytanie']) await page.getByRole('button', { name: f }).click();
  await expect(page.getByText('Wybrano 2 z 2')).toBeVisible();
  await page.getByRole('button', { name: 'Ułóż mój program' }).click();

  await expect(page.getByRole('heading', { name: 'Dobieramy program nauki dopasowany do Ciebie' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Oggi' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Skupimy się na rozmowach w pracy.')).toBeVisible();
  await expect(page.getByText('Przedstawisz się na spotkaniu')).toBeVisible();
  expect(planPrompt).toContain('Pracuję z klientami z Mediolanu');
  expect(planPrompt).toContain('angielski B2');

  // odpowiedzi trafiły do ustawień silnika
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('italiano.progress.v1')!));
  expect(saved.settings.goalMin).toBe(30);
  expect(saved.settings.targetDate).toBe('2027-09-01');
  expect(saved.profile.focus).toEqual(['speak', 'listen']);

  // po ponownym otwarciu formularz się nie pokazuje; można go wypełnić ponownie z Ustawień
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Oggi' })).toBeVisible();
  await page.getByRole('button', { name: 'Ustawienia' }).click();
  await page.getByRole('button', { name: 'Zmień odpowiedzi i ułóż program od nowa' }).click();
  await expect(page.getByLabel('Imię')).toHaveValue('Ola');
  await page.getByRole('button', { name: 'Zamknij formularz' }).click();
  await expect(page.getByRole('heading', { name: 'Impostazioni' })).toBeVisible();
  expect(errors).toEqual([]);
});
