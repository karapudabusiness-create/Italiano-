import { test, expect } from '@playwright/test';

// Rozmowa na żywo z podstawionym backendem: sesja logowania, strumień AI i ocena są udawane.
const REF = 'xtewtkgmxtonopjjoqgq';

test('rozmowa na żywo: sytuacja, strumień odpowiedzi, poprawka i ocena', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((ref) => {
    // brak rozpoznawania mowy → tryb pisania (deterministyczny w teście)
    // @ts-expect-error test
    delete window.webkitSpeechRecognition;
    // @ts-expect-error test
    delete window.SpeechRecognition;
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const payload = btoa(JSON.stringify({ sub: '00000000-0000-0000-0000-000000000001', exp, role: 'authenticated', email: 'test@example.com' }));
    const token = `${header}.${payload}.sig`;
    localStorage.setItem(
      `sb-${ref}-auth-token`,
      JSON.stringify({ access_token: token, refresh_token: 'r', expires_at: exp, expires_in: 3600, token_type: 'bearer', user: { id: '00000000-0000-0000-0000-000000000001', email: 'test@example.com', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } }),
    );
  }, REF);
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.route(/supabase\.co\/rest\/v1\//, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: r.request().method() === 'GET' ? '[]' : '{}' }));
  await page.route(/supabase\.co\/auth\/v1\//, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await page.route(/functions\/v1\/tts/, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"brak"}' }));
  await page.route(/functions\/v1\/ai/, async (r) => {
    const body = r.request().postDataJSON() as { stream?: boolean; messages: { content: string }[]; system?: string };
    if (body.stream) return r.fulfill({ status: 200, contentType: 'text/plain', body: 'Certo! Il treno per Firenze parte alle dieci. Vuole un biglietto di andata e ritorno?' });
    const last = body.messages[body.messages.length - 1].content;
    let json: unknown;
    if (last.includes('Wymyśl krótką sytuację'))
      json = { title: 'Kasa na Termini', situation_pl: 'Jesteś w kasie na dworcu.', goal_pl: 'Kup bilet do Florencji.', role: 'kasjer', opening_it: 'Buongiorno! Dove deve andare oggi?', twist: 'pociąg jest opóźniony' };
    else if (last.includes('Wypowiedź ucznia')) json = { ok: false, corrected: 'Vorrei un biglietto per Firenze.', explain: 'Po włosku „biglietto”.', tags: ['słownictwo'] };
    else json = { score: 7, goal_done: true, good: 'Jasno.', work: 'Rodzajniki.', words: [{ it: 'il binario', pl: 'peron', es: 'el andén' }] };
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ text: JSON.stringify(json) }) });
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
