import { test, expect, type Page } from '@playwright/test';
import { seedProfile } from './profile';

// Chmura i AI nie są potrzebne: testy sprawdzają tryb lokalny (bez logowania).
test.beforeEach(async ({ page }) => {
  await page.route(/supabase\.co/, (r) => r.abort());
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await seedProfile(page);
});

/** Ekran startowy: test sprawdza tryb bez konta */
async function openApp(page: Page, hash = '') {
  await page.goto('./' + hash);
  await expect(page.getByRole('heading', { name: 'Parliamo', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Zaloguj przez Google' })).toBeVisible();
  await page.getByRole('button', { name: 'Kontynuuj bez logowania' }).click();
}

function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

/** Odpowiada na bieżące ćwiczenie (pierwsza opcja / wpisuje tekst) i przechodzi dalej */
async function answerOne(page: Page) {
  if (await page.getByRole('button', { name: 'Zapamiętane, sprawdź mnie' }).isVisible().catch(() => false)) {
    await page.getByRole('button', { name: 'Zapamiętane, sprawdź mnie' }).click();
    return;
  }
  const choice = page.locator('.choice').first();
  if (await choice.isVisible().catch(() => false)) await choice.click();
  else if (await page.locator('.bank .tile').first().isVisible().catch(() => false)) {
    for (const t of await page.locator('.bank .tile').all()) await t.click();
    await page.getByRole('button', { name: 'Sprawdź' }).click();
  } else if (await page.locator('textarea').isVisible().catch(() => false)) {
    await page.locator('textarea').fill('Ciao');
    await page.getByRole('button', { name: 'Sprawdź' }).click();
    const self = page.getByRole('button', { name: 'Miałem źle' });
    if (await self.isVisible().catch(() => false)) await self.click();
  } else {
    await page.locator('.answer input').fill('ciao');
    await page.getByRole('button', { name: 'Sprawdź' }).click();
  }
  await page.getByRole('button', { name: 'Dalej' }).click();
}

test('ekran Dziś pokazuje plan dnia i test na start', async ({ page }) => {
  const errors = trackErrors(page);
  await openApp(page);
  await expect(page.getByRole('heading', { name: 'Oggi' })).toBeVisible();
  await expect(page.getByText('Plan dnia')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Zrób test' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('nowa lekcja: notatka, wprowadzenie, ćwiczenia i podsumowanie', async ({ page }) => {
  const errors = trackErrors(page);
  await openApp(page);
  await page.getByRole('button', { name: 'Pomiń' }).click();
  await page.locator('.block').nth(1).getByRole('button').click();
  await page.getByRole('button', { name: 'Rozumiem, ćwiczymy' }).click();
  await expect(page.locator('.word')).toBeVisible();
  for (let i = 0; i < 160 && !(await page.getByRole('button', { name: 'Gotowe' }).isVisible().catch(() => false)); i++) await answerOne(page);
  await expect(page.getByRole('button', { name: 'Gotowe' })).toBeVisible();
  await page.getByRole('button', { name: 'Gotowe' }).click();
  // postęp zapisany: karty wprowadzone
  await page.getByRole('button', { name: 'Postępy' }).click();
  await expect(page.locator('.kpis div').nth(1)).not.toContainText(/^0/);
  expect(errors).toEqual([]);
});

test('test na start kończy się wynikiem', async ({ page }) => {
  const errors = trackErrors(page);
  await openApp(page);
  await page.getByRole('button', { name: 'Zrób test' }).click();
  for (let i = 0; i < 160 && !(await page.getByRole('button', { name: 'Gotowe' }).isVisible().catch(() => false)); i++) await answerOne(page);
  await expect(page.getByText('Wynik testu na start')).toBeVisible();
  expect(errors).toEqual([]);
});

test('zakładki Kurs, AI, Postępy i Ustawienia renderują się', async ({ page }) => {
  const errors = trackErrors(page);
  await openApp(page);
  await page.getByRole('button', { name: 'Kurs' }).click();
  await expect(page.getByRole('heading', { name: 'Corso' })).toBeVisible();
  await expect(page.getByText('Il passato prossimo con avere')).toBeVisible();
  await page.getByRole('button', { name: 'AI' }).click();
  await expect(page.getByRole('heading', { name: 'Conversazione' })).toBeVisible();
  await page.getByRole('button', { name: 'Postępy' }).click();
  await expect(page.getByText('Szacowany poziom')).toBeVisible();
  await expect(page.getByText('Zeszyt błędów · 30 dni')).toBeVisible();
  await page.getByRole('button', { name: 'Ustawienia', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Impostazioni' })).toBeVisible();
  await expect(page.getByText('Przypomnienia', { exact: true })).toBeVisible();
  await expect(page.getByText('Konto i chmura')).toBeVisible();
  // ta sama zębatka zamyka ustawienia i wraca do poprzedniej zakładki
  await page.getByRole('button', { name: 'Zamknij ustawienia' }).click();
  await expect(page.getByText('Szacowany poziom')).toBeVisible();
  expect(errors).toEqual([]);
});

test('pusta sesja: jasny powód na środku ekranu i co zrobić zamiast tego', async ({ page }) => {
  const errors = trackErrors(page);
  // dzisiejszy limit nowych kart już wykorzystany
  await page.addInitScript(() => {
    const d = new Date();
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    localStorage.setItem('italiano.logs.v1', JSON.stringify({ [day]: { day, sec: { rev: 0, new: 600, ai: 0, quick: 0 }, answers: 0, correct: 0, newCards: 80, aiTurns: 0, errors: {} } }));
  });
  await openApp(page);
  await page.locator('.block').filter({ hasText: 'Powtórki' }).getByRole('button').click();
  await expect(page.getByRole('heading', { name: 'Wszystko powtórzone' })).toBeVisible();
  await page.getByRole('button', { name: 'Nowa lekcja' }).click();
  await expect(page.getByRole('heading', { name: 'Dzisiejsze nowe słowa za Tobą' })).toBeVisible();
  // komunikat stoi na środku ekranu, nie u góry
  const box = (await page.locator('.empty-box').boundingBox())!;
  const vh = page.viewportSize()!.height;
  expect(Math.abs(box.y + box.height / 2 - vh / 2)).toBeLessThan(vh * 0.15);
  await page.getByRole('button', { name: /Mimo to ucz się dalej/ }).click();
  await expect(page.locator('.sess-top')).toBeVisible();
  await expect(page.locator('.empty-box')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('ekran logowania: bez zaznaczenia zgody nie da się zalogować ani wejść bez konta', async ({ page }) => {
  await page.route(/supabase\.co/, (r) => r.abort());
  // nowe urządzenie: bez zapisanej zgody i profilu
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('fresh')) {
      localStorage.clear();
      sessionStorage.setItem('fresh', '1');
    }
  });
  await page.goto('./');
  const skip = page.getByRole('button', { name: 'Kontynuuj bez logowania' });
  await expect(skip).toBeDisabled();
  await expect(page.getByRole('button', { name: /Google/ })).toBeDisabled();
  await expect(page.getByRole('link', { name: 'politykę prywatności' })).toHaveAttribute('href', '/polityka-prywatnosci.html');
  await page.getByLabel(/Akceptuję politykę prywatności i mam ukończone 16 lat/).check();
  await expect(skip).toBeEnabled();
  await skip.click();
  // bez osobnego ekranu zgody: od razu formularz startowy, a zgoda zapisana
  await expect(page.getByText('Pytanie 1 z 8')).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('italiano.progress.v1') ?? '{}').consent?.version)).toBe('2026-11-29');
});
