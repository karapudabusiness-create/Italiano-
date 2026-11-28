import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
  });
}

describe('konwencje kodu', () => {
  it('efekty React mają ciało w klamrach (scrollIntoView i inne mogą zwracać obietnicę)', () => {
    const bad = files('src').filter((f) => /useEffect\(\(\) => [^{]/.test(readFileSync(f, 'utf8')));
    expect(bad).toEqual([]);
  });
});
