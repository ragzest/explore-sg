import { describe, expect, it } from 'vitest';
import { behind, version } from '../data/version';

const page = (code: string, files: string) => `<script type="module" src="/assets/index-${code}.js"></script><meta name="files" content="${files}">`;

describe('an open page and the live site', () => {
  const mine = version(page('D-nf_G_i', 'data-1 city-1'));
  it('notices when its map files are gone', () => expect(behind(mine, version(page('C7yxHKF-', 'data-2 city-1')))).toBe('files'));
  it('tells new code from new map files', () => expect(behind(mine, version(page('C7yxHKF-', 'data-1 city-1')))).toBe('code'));
  it('leaves a page alone that is up to date, or when something else answers', () => {
    expect(behind(mine, mine)).toBe('');
    expect(behind(mine, version('<h1>Sign in to the wireless network</h1>'))).toBe('');
  });
});
