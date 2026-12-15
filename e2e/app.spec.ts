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
  // zgoda jest domyślnie odznaczona: zaznaczamy ją przy wejściu bez konta
  await page.getByLabel(/Akceptuję politykę prywatności/).check();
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
  await expect(page.getByText('Przypomnienia', { exact: true })).toHaveCount(0);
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

test('ekran logowania i zakładania konta: różne widoki, zgoda tylko przy nowym koncie i wejściu bez konta', async ({ page }) => {
  // nowe urządzenie: bez zapisanej zgody i profilu
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('fresh')) {
      localStorage.clear();
      sessionStorage.setItem('fresh', '1');
    }
  });
  await page.route(/auth\/v1\/signup/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'u1', email: 'nowy@example.com', identities: [{}] }) }));
  await page.route(/auth\/v1\/recover/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await page.goto('./');

  // logowanie: bez pola zgody, z linkiem do resetu hasła
  await expect(page.getByRole('heading', { name: 'Witaj ponownie' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Zaloguj się' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button', { name: 'Zaloguj przez Google' })).toBeEnabled();
  await expect(page.locator('.auth-body > form .consent-mini')).toHaveCount(0);
  await page.getByRole('button', { name: 'Nie pamiętasz hasła?' }).click();
  await expect(page.getByRole('heading', { name: 'Nie pamiętasz hasła?' })).toBeVisible();
  await page.getByLabel('E-mail').fill('ktos@example.com');
  await page.getByRole('button', { name: 'Wyślij link' }).click();
  await expect(page.getByText(/link jest już w skrzynce/)).toBeVisible();
  await page.getByRole('button', { name: 'Wróć do logowania' }).click();

  // zakładanie konta: korzyści, siła hasła, powtórzenie i zgoda
  await page.getByRole('tab', { name: 'Załóż konto' }).click();
  await expect(page.getByRole('heading', { name: 'Zacznij naukę włoskiego' })).toBeVisible();
  await expect(page.getByText('Program ułożony przez AI')).toBeVisible();
  const create = page.getByRole('button', { name: 'Załóż konto', exact: true });
  await expect(page.getByRole('button', { name: 'Załóż konto przez Google' })).toBeDisabled();
  await page.getByLabel('E-mail').fill('nowy@example.com');
  const newPass = page.locator('input[autocomplete="new-password"]');
  await newPass.nth(0).fill('krotkie');
  await expect(page.getByText('Za krótkie', { exact: true })).toBeVisible();
  await newPass.nth(0).fill('Parliamo2027!');
  await expect(page.getByText('Mocne', { exact: true })).toBeVisible();
  await newPass.nth(1).fill('Parliamo2027?');
  await expect(page.getByText('Hasła się różnią.')).toBeVisible();
  await newPass.nth(1).fill('Parliamo2027!');
  await expect(create).toBeDisabled(); // bez zgody
  await page.getByLabel(/Akceptuję politykę prywatności i mam ukończone 16 lat/).check();
  await create.click();
  await expect(page.getByRole('heading', { name: 'Sprawdź skrzynkę' })).toBeVisible();
  await expect(page.getByText('nowy@example.com')).toBeVisible();
  await page.getByRole('button', { name: 'Wróć do logowania' }).click();

  // wejście bez konta: zgoda jest już zaznaczona, więc od razu formularz startowy
  await page.getByRole('button', { name: 'Kontynuuj bez logowania' }).click();
  await expect(page.getByText('Pytanie 1 z 8')).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('italiano.progress.v1') ?? '{}').consent?.version)).toBe('2026-12-15');
});

test('wejście bez konta bez wcześniejszej zgody pokazuje pole zgody przy przycisku', async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('fresh')) {
      localStorage.clear();
      sessionStorage.setItem('fresh', '1');
    }
  });
  await page.goto('./');
  const skip = page.getByRole('button', { name: 'Kontynuuj bez logowania' });
  await skip.click();
  await expect(skip).toBeDisabled();
  await page.getByLabel(/Akceptuję politykę prywatności/).check();
  await skip.click();
  await expect(page.getByText('Pytanie 1 z 8')).toBeVisible();
});

test('głos tylko na stuknięcie: nic nie gra samo, po każdej odpowiedzi jest głośnik, przy wpisywaniu są włoskie znaki', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __spoken: string[] };
    w.__spoken = [];
    const orig = speechSynthesis.speak.bind(speechSynthesis);
    speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
      if (u.text.trim()) w.__spoken.push(u.text);
      orig(u);
    };
  });
  const spoken = () => page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken.length);
  const errors = trackErrors(page);
  await openApp(page);
  await page.getByRole('button', { name: 'Pomiń' }).click();
  await page.locator('.block').nth(1).getByRole('button').click();
  await page.getByRole('button', { name: 'Rozumiem, ćwiczymy' }).click();
  await expect(page.locator('.word')).toBeVisible();
  let typed = 0;
  for (let i = 0; i < 160 && !(await page.getByRole('button', { name: 'Gotowe' }).isVisible().catch(() => false)); i++) {
    if (await page.locator('.answer input, .answer textarea').first().isVisible().catch(() => false)) {
      await expect(page.locator('.accents button', { hasText: 'à' })).toBeVisible();
      typed++;
    }
    await answerOne(page);
    expect(await spoken()).toBe(0);
  }
  expect(typed).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('kafelek szybkiej sesji nie obiecuje 5 minut przy celu dziennym na 9 minut', async ({ page }) => {
  await openApp(page);
  const tile = page.locator('.block').filter({ hasText: 'Szybka sesja' });
  await expect(tile).toContainText('po ok. 5 minut');
  await expect(tile).not.toContainText('Szybkie 5 minut');
});

test('po odpowiedzi w ćwiczeniu jest głośnik z poprawną odpowiedzią', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: 'Pomiń' }).click();
  await page.locator('.block').nth(1).getByRole('button').click();
  await page.getByRole('button', { name: 'Rozumiem, ćwiczymy' }).click();
  // wprowadzenia pomijamy aż do pierwszego ćwiczenia
  for (let i = 0; i < 20 && (await page.getByRole('button', { name: 'Zapamiętane, sprawdź mnie' }).isVisible().catch(() => false)); i++)
    await page.getByRole('button', { name: 'Zapamiętane, sprawdź mnie' }).click();
  const choice = page.locator('.choice').first();
  if (await choice.isVisible().catch(() => false)) await choice.click();
  else {
    await page.locator('.answer input, .answer textarea').first().fill('ciao');
    await page.getByRole('button', { name: 'Sprawdź' }).click();
    const self = page.getByRole('button', { name: 'Miałem źle' });
    if (await self.isVisible().catch(() => false)) await self.click();
  }
  await expect(page.locator('.feedback .fb-audio .speaker').first()).toBeVisible();
});
