import { test, expect } from '@playwright/test';
import { mockBackend } from './mock';

const SYLLABUS = [{ unit: 'u01' }, { level: 'A1', title: 'In ufficio', sub: 'Biuro i współpracownicy', brief: 'Słownictwo biurowe, przedstawianie się w pracy, rozmowy z klientem z Mediolanu.' }, { unit: 'u02' }, { unit: 'u04' }, { level: 'A1', title: 'La riunione', sub: 'Spotkania', brief: 'Umawianie spotkań, godziny, dni tygodnia, prowadzenie krótkiej rozmowy na spotkaniu.' }, { unit: 'u03' }, { level: 'A2', title: 'Il cliente', sub: 'Rozmowy z klientem', brief: 'Prośby, grzeczne formy z Lei, oferta, cena, termin dostawy.' }];

test('formularz startowy: pytania po kolei, plan od AI, potem panel nauki', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let planPrompt = '';
  let lessonCalls = 0;
  await mockBackend(
    page,
    (b) => {
      if (b.system?.includes('metodykiem') && b.messages[0].content.includes('PROGRAM KURSU')) {
        planPrompt = b.messages[0].content;
        return { syllabus: SYLLABUS };
      }
      if (b.system?.includes('metodykiem')) {
        return { summary: 'Skupimy się na rozmowach w pracy.', note: 'Uczennica pracuje z Włochami.', milestones: [{ title: 'Przedstawisz się na spotkaniu', by: '2027-03-01' }], scenarios: ['spotkanie z klientem w Mediolanie'] };
      }
      // pisanie lekcji i korekta: lekcja „In ufficio” pod uczennicę
      if (b.system?.includes('autorem kursu') || b.system?.includes('redaktorem')) {
        lessonCalls++;
        const words = ['la scrivania', 'il collega', 'la riunione', 'il cliente', 'la email', 'il progetto', 'la scadenza', 'il capo', 'l’ufficio', 'la stampante'];
        return { title: 'In ufficio', sub: 'Biuro', note: 'Notatka', items: words.map((w) => ({ it: w, pl: 'pl ' + w, es: '', ex: `Ecco ${w} nuovo.`, ex_pl: 'Oto.' })), conj: [], gram: [] };
      }
      return {};
    },
    { profile: false },
  );
  await page.goto('./');
  // najpierw zgoda na politykę prywatności
  await expect(page.getByRole('heading', { name: 'Zanim zaczniemy' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Przeczytaj pełną politykę prywatności' })).toHaveAttribute('href', '/polityka-prywatnosci.html');
  const accept = page.getByRole('button', { name: 'Akceptuję i przechodzę dalej' });
  await expect(accept).toBeDisabled();
  await page.getByLabel(/Akceptuję politykę prywatności i potwierdzam, że mam ukończone 16 lat/).check();
  await accept.click();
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
  // ekran z gotowym programem: cała ścieżka lekcji, pierwsza lekcja AI już napisana
  await expect(page.getByRole('heading', { name: 'Ola, Twój program jest gotowy' })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.onb-path li')).toHaveCount(6);
  await expect(page.locator('.onb-path li').filter({ hasText: 'In ufficio' })).toContainText('napisana dla Ciebie');
  await expect(page.locator('.onb-path li').filter({ hasText: 'La riunione' })).toContainText('AI napisze ją dla Ciebie');
  expect(lessonCalls).toBe(2); // napisanie + korekta, tylko pierwszej lekcji
  await page.getByRole('button', { name: 'Zaczynamy' }).click();
  await expect(page.getByRole('heading', { name: 'Oggi' })).toBeVisible();
  await expect(page.getByText('Skupimy się na rozmowach w pracy.')).toBeVisible();
  await expect(page.getByText('Przedstawisz się na spotkaniu')).toBeVisible();
  expect(planPrompt).toContain('Pracuję z klientami z Mediolanu');
  expect(planPrompt).toContain('angielski B2');

  // odpowiedzi trafiły do ustawień silnika
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('italiano.progress.v1')!));
  expect(saved.settings.goalMin).toBe(30);
  expect(saved.settings.targetDate).toBe('2027-09-01');
  expect(saved.profile.focus).toEqual(['speak', 'listen']);
  expect(saved.consent.version).toBe('2026-11-29');

  // kurs według programu ułożonego przez AI: tematy pod ucznia w wyznaczonej kolejności
  await page.getByRole('button', { name: 'Kurs' }).click();
  await expect(page.getByText('In ufficio')).toBeVisible();
  await expect(page.getByText('Il cliente')).toBeVisible();
  // lekcja o hiszpańskim (u02) wypada, bo uczennica go nie zna
  expect(saved.plan.syllabus).toHaveLength(6);
  await expect(page.getByText(/dallo spagnolo/)).toHaveCount(0);

  // po ponownym otwarciu formularz się nie pokazuje; można go wypełnić ponownie z Ustawień
  await page.goto('./#oggi');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Oggi' })).toBeVisible();
  await page.getByRole('button', { name: 'Ustawienia' }).click();
  await page.getByRole('button', { name: 'Zmień odpowiedzi i ułóż program od nowa' }).click();
  await expect(page.getByLabel('Imię')).toHaveValue('Ola');
  await page.getByRole('button', { name: 'Zamknij formularz' }).click();
  await expect(page.getByRole('heading', { name: 'Impostazioni' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('polityka prywatności otwiera się jako osobna strona z powrotem do aplikacji', async ({ page }) => {
  await page.goto('./polityka-prywatnosci.html');
  await expect(page.getByRole('heading', { name: 'Polityka prywatności' })).toBeVisible();
  await expect(page.getByText('karapuda.business@gmail.com').first()).toBeVisible();
  await expect(page.getByText(/ukończyły 16 lat/)).toBeVisible();
  await expect(page.getByRole('link', { name: '← Wróć do aplikacji' }).first()).toHaveAttribute('href', '/');
});
