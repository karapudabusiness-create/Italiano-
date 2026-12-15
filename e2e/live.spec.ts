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

/** Udawany mikrofon: każdy start „słyszy” kolejną wypowiedź; tryb hang = mikrofon nie startuje (jak bez stuknięcia na iPhonie) */
async function fakeMic(page: import('@playwright/test').Page, opts: { hangFirst?: boolean } = {}) {
  // czysty JavaScript jako tekst: kompilator testów nie dołoży funkcji pomocniczych spoza skryptu
  await page.addInitScript({
    content: `(() => {
      const said = ['Buongiorno, un biglietto per Firenze', 'Andata e ritorno, grazie', 'Va bene, grazie mille', 'Arrivederci'];
      const hangFirst = ${opts.hangFirst ? 'true' : 'false'};
      let n = 0, starts = 0;
      function Rec() {
        const self = this;
        self.onresult = self.onend = self.onstart = self.onaudiostart = self.onerror = null;
        self.start = function () {
          starts++;
          window.__micStarts = starts;
          if (hangFirst && starts === 1) return; // mikrofon nie rusza, jak bez stuknięcia na iPhonie
          setTimeout(function () { self.onstart && self.onstart(); }, 20);
          setTimeout(function () {
            const res = [{ transcript: said[n++ % said.length] }];
            res.isFinal = true;
            self.onresult && self.onresult({ results: [res] });
            self.onend && self.onend();
          }, 150);
        };
        self.stop = function () { self.onend && self.onend(); };
        self.abort = function () { self.onend && self.onend(); };
      }
      window.SpeechRecognition = Rec;
      window.webkitSpeechRecognition = Rec;
    })();`,
  });
}

const liveReply = (body: { stream?: boolean; messages: { content: string }[] }) => {
  if (body.stream) return `Risposta numero ${body.messages.filter((m) => (m as { role?: string }).role === 'user').length}. E poi?`;
  const last = body.messages[body.messages.length - 1].content;
  if (last.includes('Wymyśl krótką sytuację'))
    return { title: 'Kasa na Termini', situation_pl: 'Jesteś w kasie.', goal_pl: 'Kup bilet.', role: 'kasjer', opening_it: 'Buongiorno! Dove va?', twist: 'opóźnienie', phrases: [{ it: 'un biglietto per…', pl: 'bilet do…' }] };
  if (last.includes('Wypowiedź ucznia')) return { ok: true, corrected: '', explain: '', tags: [] };
  return { score: 8, goal_done: true, good: 'ok', work: 'ok', words: [] };
};

test('rozmowa na żywo: mikrofon słucha także po drugiej i trzeciej odpowiedzi AI', async ({ page }) => {
  await mockBackend(page, liveReply); // usuwa mikrofon przeglądarki, więc udawany dodajemy po nim
  await fakeMic(page);
  await page.goto('./');
  await page.getByRole('button', { name: 'AI', exact: true }).click();
  await page.getByRole('button', { name: /Rozmowa na żywo/ }).click();
  await expect(page.getByText('un biglietto per…')).toBeVisible(); // gotowe zwroty na poziomie ucznia
  await page.getByRole('button', { name: 'Zaczynamy' }).click();
  await expect(page.getByText('Buongiorno, un biglietto per Firenze')).toBeVisible();
  await expect(page.getByText('Andata e ritorno, grazie')).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('Va bene, grazie mille')).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(/Risposta numero 3/)).toBeVisible({ timeout: 15000 });
});

test('rozmowa na żywo: zawieszony mikrofon prosi o stuknięcie i po nim słucha', async ({ page }) => {
  await mockBackend(page, liveReply);
  await fakeMic(page, { hangFirst: true });
  await page.goto('./');
  await page.getByRole('button', { name: 'AI', exact: true }).click();
  await page.getByRole('button', { name: /Rozmowa na żywo/ }).click();
  await page.getByRole('button', { name: 'Zaczynamy' }).click();
  await expect(page.getByText('Stuknij mikrofon i mów.')).toBeVisible({ timeout: 14000 });
  await page.getByRole('button', { name: 'Mikrofon' }).click();
  await expect(page.getByText('Buongiorno, un biglietto per Firenze')).toBeVisible();
  await expect(page.getByText(/Risposta numero 1/)).toBeVisible({ timeout: 15000 });
});

test('ucięta odpowiedź AI przy tworzeniu sytuacji: jedna naprawa i sytuacja się pokazuje', async ({ page }) => {
  let calls = 0;
  await mockBackend(page, (body) => {
    const last = body.messages[body.messages.length - 1].content;
    if (last.includes('Wymyśl krótką sytuację')) {
      calls++;
      return '{"title":"Kasa na Termini","situation_pl":"Jesteś w kasie.","goal_pl":"Kup bil'; // ucięte w połowie
    }
    if (last.includes('poprawny (albo kompletny) JSON')) {
      calls++;
      return { title: 'Kasa na Termini', situation_pl: 'Jesteś w kasie.', goal_pl: 'Kup bilet.', role: 'kasjer', opening_it: 'Buongiorno!', twist: 'opóźnienie', phrases: [] };
    }
    return { score: 5, goal_done: false, good: '', work: '', words: [] };
  });
  await page.goto('./');
  await page.getByRole('button', { name: 'AI', exact: true }).click();
  await page.getByRole('button', { name: /Rozmowa na żywo/ }).click();
  await expect(page.getByText('Kasa na Termini')).toBeVisible();
  await expect(page.getByText('nie zwróciło danych')).toHaveCount(0);
  expect(calls).toBe(2);
});

/** Udawany mikrofon do nagrywania: ton przez 0,7 s („mowa”), potem cisza — co każde włączenie mikrofonu */
async function fakeRecorderMic(page: import('@playwright/test').Page) {
  await page.addInitScript({
    content: `(() => {
      window.__gum = 0;
      navigator.mediaDevices.getUserMedia = async function () {
        window.__gum++;
        const c = new AudioContext();
        await c.resume();
        const osc = c.createOscillator();
        const g = c.createGain();
        osc.frequency.value = 220;
        g.gain.value = 0;
        const dest = c.createMediaStreamDestination();
        osc.connect(g); g.connect(dest); osc.start();
        const t = c.currentTime + 0.4;
        g.gain.setValueAtTime(0.6, t);
        g.gain.setValueAtTime(0, t + 0.7);
        return dest.stream;
      };
    })();`,
  });
}

test('nagrywanie wypowiedzi: każda tura rozpoznana przez serwer, także po odpowiedziach AI', async ({ page }) => {
  await mockBackend(page, liveReply);
  await fakeRecorderMic(page);
  const said = ['Buongiorno, un biglietto per Firenze', 'Andata e ritorno, grazie', 'Va bene, grazie mille'];
  let stt = 0;
  await page.route(/functions\/v1\/stt/, (r) => {
    const text = said[stt++ % said.length];
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ text }) });
  });
  await page.goto('./');
  await page.getByRole('button', { name: 'AI', exact: true }).click();
  await page.getByRole('button', { name: /Rozmowa na żywo/ }).click();
  await page.getByRole('button', { name: 'Zaczynamy' }).click();
  await expect(page.getByText('Buongiorno, un biglietto per Firenze')).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('Andata e ritorno, grazie')).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('Va bene, grazie mille')).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(/Risposta numero 3/)).toBeVisible({ timeout: 15000 });
  expect(stt).toBeGreaterThanOrEqual(3);
});
