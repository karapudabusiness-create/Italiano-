import type { Page, Route } from '@playwright/test';
import { seedProfile } from './profile';

const REF = 'xtewtkgmxtonopjjoqgq';

/** Udawane zalogowanie i backend: odpowiedzi AI wybiera funkcja reply na podstawie treści zapytania */
export async function mockBackend(page: Page, reply: (body: { stream?: boolean; messages: { content: string }[]; system?: string }) => unknown, opts: { profile?: boolean } = {}) {
  if (opts.profile !== false) await seedProfile(page);
  // okienko przypomnień ma osobny test (push.spec); w pozostałych jest odłożone
  else await page.addInitScript(() => {
    if (!localStorage.getItem('italiano.push.dismissed')) localStorage.setItem('italiano.push.dismissed', String(Date.now() + 864e5));
  });
  await page.addInitScript((ref) => {
    // @ts-expect-error test
    delete window.webkitSpeechRecognition;
    // @ts-expect-error test
    delete window.SpeechRecognition;
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const b64 = (o: unknown) => btoa(JSON.stringify(o));
    const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: '00000000-0000-0000-0000-000000000001', exp, role: 'authenticated' })}.sig`;
    localStorage.setItem(
      `sb-${ref}-auth-token`,
      JSON.stringify({ access_token: token, refresh_token: 'r', expires_at: exp, expires_in: 3600, token_type: 'bearer', user: { id: '00000000-0000-0000-0000-000000000001', email: 'test@example.com', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } }),
    );
  }, REF);
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.route(/rest\/v1\/rpc\/user_limits/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ minutes: 60, ai_tokens: 190000, tts_chars: 1800, used_tokens: 47500, used_chars: 1700 }) }));
  await page.route(/supabase\.co\/rest\/v1\/(?!rpc\/user_limits)/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: r.request().method() === 'GET' ? '[]' : '{}' }));
  await page.route(/supabase\.co\/auth\/v1\//, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await page.route(/functions\/v1\/tts/, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"brak"}' }));
  await page.route(/functions\/v1\/ai/, async (r: Route) => {
    const body = r.request().postDataJSON();
    const out = await reply(body);
    if (body.stream) return r.fulfill({ status: 200, contentType: 'text/plain', body: String(out) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ text: JSON.stringify(out) }) });
  });
}
