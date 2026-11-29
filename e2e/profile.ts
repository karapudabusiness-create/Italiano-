import type { Page } from '@playwright/test';

/** Wypełniony formularz startowy, żeby testy innych ekranów nie zatrzymywały się na nim */
export async function seedProfile(page: Page) {
  await page.addInitScript(() => {
    // okienko przypomnień ma osobny test; w pozostałych odłożone „na później”
    if (!localStorage.getItem('italiano.push.dismissed')) localStorage.setItem('italiano.push.dismissed', String(Date.now() + 864e5));
    if (localStorage.getItem('italiano.progress.v1')) return;
    const now = Date.now();
    localStorage.setItem(
      'italiano.progress.v1',
      JSON.stringify({
        v: 1,
        createdAt: now,
        updatedAt: now,
        settings: {},
        cards: {},
        notesSeen: {},
        recent: [],
        tests: [],
        aiUnits: [],
        consent: { version: '2026-11-29', at: now },
        profile: { v: 1, at: now, name: 'Test', goals: ['Podróże i wakacje'], description: 'Wakacje we Włoszech, restauracje i hotele.', hasDeadline: true, stage: 'a2', deadline: '2027-02-15', level: 'a1', languages: [{ lang: 'Hiszpański', level: 'B1' }], minutes: 60, focus: ['speak'] },
        plan: { at: now, summary: 'Plan testowy.', note: 'Uczeń testowy.', milestones: [{ title: 'Zamówisz jedzenie', by: '2027-01-10' }], scenarios: [] },
      }),
    );
  });
}
