import { describe, expect, it } from 'vitest';
import { emptyProgress, mergeProgress } from './progress';
import { applyProfile, applyReview, lessonsAhead, splitSyllabus, fallbackPlan, resolveSyllabus, sanitizeSyllabus, knowsSpanish, profileStepValid, sanitizePlan, unitsForProfile, type LearnerProfile } from './profile';
import { pickMode } from './session';
import { ROADMAP, UNITS } from '../content/course';
import { buildCatalog } from './catalog';

const prof = (over: Partial<LearnerProfile> = {}): LearnerProfile => ({
  v: 1,
  at: 1000,
  name: 'Ola',
  goals: ['Praca'],
  description: 'Chcę rozmawiać z klientami z Mediolanu.',
  hasDeadline: true,
  stage: 'b1',
  deadline: '2027-09-01',
  level: 'a0',
  languages: [{ lang: 'Angielski', level: 'B2' }],
  minutes: 30,
  focus: ['speak', 'listen'],
  ...over,
});

describe('profil ucznia', () => {
  it('odpowiedzi ustawiają cel, termin i tempo', () => {
    const p = emptyProgress();
    applyProfile(p, prof(), null);
    expect(p.settings.goalMin).toBe(30);
    expect(p.settings.targetDate).toBe('2027-09-01');
    expect(p.settings.targetKnown).toBe(1600);
    expect(p.settings.showEsHint).toBe(false);
    expect(p.placementDone).toBe(true); // od zera: bez testu na start
  });

  it('bez terminu cel jest rok do przodu, a test na start czeka na osobę, która coś umie', () => {
    const p = emptyProgress();
    applyProfile(p, prof({ hasDeadline: false, stage: undefined, deadline: undefined, level: 'a1' }), null, new Date('2026-12-01T12:00:00'));
    expect(p.settings.targetDate).toBe('2027-12-01');
    expect(p.placementDone).toBeFalsy();
  });

  it('bez hiszpańskiego kurs pomija mosty i fałszywych przyjaciół', () => {
    const withEs = buildCatalog(unitsForProfile(UNITS, prof({ languages: [{ lang: 'Hiszpański', level: 'B1' }] })));
    const noEs = buildCatalog(unitsForProfile(UNITS, prof()));
    expect([...withEs.cards.values()].some((c) => c.kind === 'tr' || c.kind === 'ff')).toBe(true);
    expect([...noEs.cards.values()].some((c) => c.kind === 'tr' || c.kind === 'ff')).toBe(false);
    expect(knowsSpanish(undefined)).toBe(true); // dotychczasowi użytkownicy bez formularza
  });

  it('priorytet zwiększa udział jego ćwiczeń', () => {
    const card = [...buildCatalog(UNITS).cards.values()].find((c) => c.kind === 'v' && c.exIt && c.exPl)!;
    const st = { stage: 4, due: 0, last: 1, reps: 5, lapses: 0, stability: 10, difficulty: 5 } as never;
    const count = (focus?: LearnerProfile['focus']) => {
      let n = 0;
      let seed = 1;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let k = 0; k < 2000; k++) if (pickMode(card, st, { tts: true, focus }, rnd) === 'speak') n++;
      return n;
    };
    expect(count(['speak'])).toBeGreaterThan(count() * 1.5);
  });

  it('walidacja kroków formularza', () => {
    expect(profileStepValid('name', { name: '  ' })).toBe(false);
    expect(profileStepValid('description', { description: 'krótko' })).toBe(false);
    expect(profileStepValid('languages', {})).toBe(false);
    expect(profileStepValid('languages', { languages: [] })).toBe(true);
    expect(profileStepValid('languages', { languages: [{ lang: 'Angielski', level: '' }] })).toBe(false);
    expect(profileStepValid('focus', { focus: ['speak', 'listen', 'read'] })).toBe(false);
    expect(profileStepValid('stage', { stage: 'a2', deadline: '2000-01-01' })).toBe(false);
  });

  it('plan od AI jest sprawdzany, a przy błędnych danych zostaje plan zapasowy', () => {
    const ok = sanitizePlan({ summary: 'S', note: 'N', milestones: [{ title: 'B', by: '2027-05-01' }, { title: 'A', by: '2027-02-01' }, { title: 'x', by: 'kiedyś' }], scenarios: ['bar', 3 as never] }, prof());
    expect(ok.milestones.map((m) => m.title)).toEqual(['A', 'B']);
    expect(ok.scenarios).toEqual(['bar']);
    expect(sanitizePlan({ summary: '' }, prof()).fallback).toBe(true);
    expect(fallbackPlan(prof()).milestones[0].by).toBe('2027-09-01');
  });

  it('scalanie: wygrywa nowszy profil razem z jego ustawieniami', () => {
    const a = emptyProgress(1);
    applyProfile(a, prof({ at: 5000 }), null);
    a.updatedAt = 10;
    const b = emptyProgress(2); // świeże urządzenie: nowszy dokument, ale bez profilu
    b.updatedAt = 99;
    const m = mergeProgress(a, b);
    expect(m.profile?.name).toBe('Ola');
    expect(m.settings.goalMin).toBe(30);
  });

  it('program od AI: gotowe lekcje w swojej kolejności, nowe tematy z opisem, start od gotowej lekcji', () => {
    const topic = (t: string) => ({ level: 'A1', title: t, sub: 's', brief: 'Gramatyka i słownictwo pod pracę w biurze, rozmowy z klientem.' });
    const s = sanitizeSyllabus([topic('Al lavoro'), { unit: 'u05' }, topic('In ufficio'), { unit: 'u02' }, { unit: 'nie-ma' }, { unit: 'u02' }, topic('Il cliente'), { level: 'C2', title: 'x', brief: 'za krótki' }, topic('Riunioni')], UNITS, 1)!;
    expect(s[0]).toBe('u02'); // lekcja gotowa na start
    const refs = s.filter((x) => typeof x === 'string');
    expect(refs).toEqual(['u02', 'u05']);
    expect(s.filter((x) => typeof x !== 'string').map((t) => (t as { title: string }).title)).toEqual(['Al lavoro', 'In ufficio', 'Il cliente', 'Riunioni']);
    expect(sanitizeSyllabus([{ unit: 'u01' }], UNITS)).toBeUndefined();
  });

  it('kurs według programu: kolejność, tematy do napisania i zachowane zaczęte lekcje', () => {
    const t1 = { id: 'p1', week: 0, level: 'A1' as const, title: 'Al lavoro', sub: '', brief: 'b' };
    const t2 = { id: 'p2', week: 0, level: 'A1' as const, title: 'Riunioni', sub: '', brief: 'b' };
    const written = { ...UNITS[0], id: 'p1', source: 'ai' as const };
    const P = { [`v:${UNITS[3].id}:0`]: {} } as never; // zaczęta lekcja spoza programu
    const r = resolveSyllabus([UNITS[0].id, t1, UNITS[2].id, t2], UNITS, [written], P, 60);
    expect(r.units.map((u) => u.id)).toEqual([UNITS[0].id, 'p1', UNITS[2].id, UNITS[3].id]);
    expect(r.sequence.find((x) => x.unit?.id === UNITS[3].id)?.kept).toBe(true);
    expect(r.pending.map((t) => t.id)).toEqual(['p2']);
    expect(r.sequence.findIndex((x) => x.topic?.id === 'p2')).toBe(3);
  });

  it('poziom B1: żadnych lekcji poniżej B1, a bez AI program zapasowy też od B1', () => {
    const topic = (level: string, t: string) => ({ level, title: t, sub: 's', brief: 'Gramatyka i słownictwo pod pracę w biurze, rozmowy z klientem.' });
    const s = sanitizeSyllabus([{ unit: 'u01' }, { unit: 'u10' }, topic('A1', 'Ciao'), topic('B1', 'Il congiuntivo'), topic('B1', 'Riunioni'), topic('B2', 'Trattative'), topic('B1', 'Email'), topic('B1', 'Clienti'), topic('B1', 'Viaggi')], UNITS, 1, 'B1')!;
    expect(s.every((x) => typeof x !== 'string')).toBe(true);
    expect(s.map((x) => (x as { level: string }).level).every((l) => l === 'B1' || l === 'B2')).toBe(true);
    const fb = fallbackPlan(prof({ level: 'b1' }), 1, UNITS, ROADMAP);
    expect(fb.syllabus?.length).toBeGreaterThanOrEqual(3);
    expect(fb.syllabus!.every((x) => typeof x !== 'string' && x.level === 'B1')).toBe(true);
    expect(fallbackPlan(prof({ level: 'a0' }), 1, UNITS, ROADMAP).syllabus).toBeUndefined();
  });

  it('przegląd tygodnia zmienia tylko dalszą, nieruszoną część programu', () => {
    const t = (id: string, title: string) => ({ id, week: 0, level: 'A1' as const, title, sub: '', brief: 'Gramatyka i słownictwo pod rozmowy w pracy.' });
    const syllabus = ['u01', t('p1', 'Al lavoro'), 'u03', t('p2', 'Riunioni'), t('p3', 'Clienti')];
    const written = [{ ...UNITS[0], id: 'p1', source: 'ai' as const }];
    const P = { 'v:u03:0': {} } as never; // u03 zaczęta
    expect(splitSyllabus(syllabus, written, P).rest.map((x) => (typeof x === 'string' ? x : x.id))).toEqual(['p2', 'p3']);
    const plan = { ...fallbackPlan(prof()), syllabus };
    const brief = 'Powtórka przyimków i nowe słownictwo do maili w pracy.';
    const next = applyReview(plan, { summary: 'Dobry tydzień.', changes: ['Dokładam przyimki'], upcoming: [{ unit: 'u01' }, { level: 'A1', title: 'Le preposizioni', sub: 'x', brief }, { level: 'A2', title: 'Email', sub: 'x', brief }] }, UNITS, written, P, 'A1', 5)!;
    expect(next.syllabus!.slice(0, 3)).toEqual(syllabus.slice(0, 3)); // ruszona część bez zmian
    expect(next.syllabus!.slice(3).map((x) => (typeof x === 'string' ? x : x.title))).toEqual(['Le preposizioni', 'Email']); // u01 już było
    expect(next.reviews?.at(-1)?.changes).toEqual(['Dokładam przyimki']);
    expect(applyReview(plan, { summary: '' }, UNITS, written, P, 'A1')).toBeNull();
  });

  it('zaczęte lekcje AI z poprzedniego planu są na początku ścieżki, przed nienapisanymi tematami', () => {
    const t = { id: 'p9', week: 0, level: 'B1' as const, title: 'Il congiuntivo', sub: '', brief: 'b' };
    const old = { ...UNITS[0], id: 'pold-1', source: 'ai' as const };
    const fresh = { ...UNITS[0], id: 'pold-2', source: 'ai' as const }; // napisana, ale nie zaczęta
    const P = { 'v:pold-1:0': {} } as never;
    const r = resolveSyllabus([t], UNITS, [old, fresh], P, 60);
    expect(r.sequence[0].unit?.id).toBe('pold-1');
    expect(r.sequence[0].kept).toBeFalsy();
    expect(r.sequence[1].topic?.id).toBe('p9');
    expect(r.sequence.at(-1)?.unit?.id).toBe('pold-2');
  });

  it('przegląd nie obcina programu: za krótka dalsza część od AI zostaje odrzucona', () => {
    const t = (id: string) => ({ id, week: 0, level: 'A1' as const, title: id, sub: '', brief: 'Gramatyka i słownictwo pod rozmowy w pracy.' });
    const syllabus = ['u01', t('p1'), t('p2'), t('p3'), t('p4'), t('p5')];
    const plan = { ...fallbackPlan(prof()), syllabus };
    const brief = 'Nowy temat z gramatyką i słownictwem do pracy.';
    const short = applyReview(plan, { summary: 'S', upcoming: [{ level: 'A1', title: 'X', sub: '', brief }, { level: 'A1', title: 'Y', sub: '', brief }] }, UNITS, [], {}, 'A1', 5, 4)!;
    expect(short.syllabus).toEqual(syllabus); // 2 < 4: program bez zmian, ale przegląd zapisany
    expect(short.reviews?.length).toBe(1);
    expect(lessonsAhead(prof({ minutes: 60 }), undefined, Date.parse('2026-12-01'))).toBe(24);
    expect(lessonsAhead(prof({ minutes: 10 }), '2027-01-01', Date.parse('2026-12-01'))).toBe(6);
  });
});
