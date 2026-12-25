import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const art = readFileSync('pipeline/shopart.py', 'utf8'), glsl = readFileSync('src/engine/facades.ts', 'utf8');
const trades = [...art.slice(art.indexOf('SHOPS = [')).matchAll(/\("([A-Z][A-Z &]+)", "[^"]*",/g)].map((m) => m[1]);

describe('shops', () => {
  it('has 32 trades for streets and 16 for malls', () => {
    expect(trades).toHaveLength(48);
    expect(trades[32]).toBe('DEPARTMENT STORE');
  });
  it('keeps the lists in the shader in step with the picture', () => {
    const open = Number(glsl.match(/slot < 32\. && \((\d+)u/)![1]);
    const names = trades.slice(0, 32).filter((_, i) => Math.floor(open / 2 ** i) % 2);
    expect(names).toEqual(['KOPITIAM', 'HARDWARE', 'FLORIST', 'CHICKEN RICE', 'PROVISION SHOP', 'BUBBLE TEA', 'NASI LEMAK', 'ROTI PRATA', 'BICYCLES', 'SEAFOOD RESTAURANT', 'FRUITS & VEGETABLES', 'NOODLE HOUSE', 'SPICES']);
    const [w, h] = [art.match(/^W, K = (\d+)/m)![1], 6 * (60 + 168 + 72)];
    expect(glsl).toContain(`vec2(${w}., ${h}.)`);
  });
});
