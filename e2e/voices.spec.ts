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

test('próbka gra tylko ręcznie wybrany głos; zmiana głosu i wyjście z Ustawień uciszają poprzednią', async ({ page }) => {
  await mockBackend(page, () => ({}));
  await page.addInitScript(() => {
    const w = window as unknown as { __plays: string[] };
    w.__plays = [];
    const orig = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (this.src.startsWith('blob:')) w.__plays.push(this.src);
      return orig.call(this);
    };
  });
  const asked: string[] = [];
  await page.route(/functions\/v1\/tts/, async (r) => {
    const b = r.request().postDataJSON();
    if (b.action === 'voices') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ voices: [{ id: 'f1', name: 'Giulia', desc: 'female' }, { id: 'm1', name: 'Marco', desc: 'male' }, { id: 'm2', name: 'Luca', desc: 'male' }] }) });
    if (b.action === 'usage') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ used: 1, limit: 30000 }) });
    asked.push(b.voice);
    await new Promise((x) => setTimeout(x, 1200));
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ url: `https://xtewtkgmxtonopjjoqgq.supabase.co/storage/v1/object/public/tts/${b.voice}.wav` }) });
  });
  // krótki, prawidłowy plik WAV (1 s ciszy)
  const wav = Buffer.alloc(44 + 8000);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + 8000, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(8000, 40);
  await page.route(/object\/public\/tts/, (r) => r.fulfill({ status: 200, contentType: 'audio/wav', body: wav }));
  const plays = () => page.evaluate(() => (window as unknown as { __plays: string[] }).__plays.length);

  await page.goto('./');
  await page.getByRole('button', { name: 'Ustawienia', exact: true }).click();
  // próbka Giulii się ładuje, a w tym czasie zmieniamy rodzaj głosu: Giulia nie może już zagrać
  await page.getByRole('button', { name: 'Posłuchaj głosu' }).click();
  await page.getByRole('radio', { name: 'Męski' }).click();
  await page.waitForTimeout(2000);
  expect(await plays()).toBe(0);
  // ręcznie wybrany głos gra swoją próbkę
  await page.locator('#eleven-voice').selectOption('m2');
  await page.getByRole('button', { name: 'Posłuchaj głosu' }).click();
  await expect.poll(plays, { timeout: 5000 }).toBe(1);
  expect(asked.at(-1)).toBe('m2');
  // próbka innego (jeszcze nienagranego) głosu i od razu wyjście z Ustawień: nic już nie zagra
  await page.locator('#eleven-voice').selectOption('m1');
  await page.getByRole('button', { name: 'Posłuchaj głosu' }).click();
  await page.getByRole('button', { name: 'Dziś' }).click();
  await page.waitForTimeout(2500);
  expect(await plays()).toBe(1);
});
