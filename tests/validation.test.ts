import { describe, expect, it } from 'vitest';
import {
  PLAYER_COLORS,
  RateLimiter,
  readPosition,
  sanitizeCode,
  sanitizeColor,
  sanitizeName,
  sanitizeRoomCode,
  withinReach,
} from '@lost-signal/shared';

describe('input sanitising', () => {
  it('clamps names and strips markup', () => {
    expect(sanitizeName('  Ada  ')).toBe('Ada');
    expect(sanitizeName('<script>')).toBe('script');
    expect(sanitizeName('a')).toBe('Explorer');
    expect(sanitizeName(42)).toBe('Explorer');
    expect(sanitizeName('admin')).toBe('Explorer');
    expect(sanitizeName('x'.repeat(40))).toHaveLength(16);
  });

  it('only accepts known colour indices', () => {
    expect(sanitizeColor(2)).toBe(2);
    expect(sanitizeColor(9)).toBe(0);
    expect(sanitizeColor(-1)).toBe(0);
    expect(sanitizeColor('2' as unknown as number)).toBe(2);
    expect(sanitizeColor('nope' as unknown as number)).toBe(0);
    expect(PLAYER_COLORS).toHaveLength(4);
  });

  it('keeps codes and room ids to safe characters', () => {
    expect(sanitizeCode('48ab21xx')).toBe('4821');
    expect(sanitizeCode('12345')).toBe('1234');
    expect(sanitizeRoomCode('AB-12_cd!')).toBe('AB-12_cd');
  });

  it('rejects malformed position packets', () => {
    expect(readPosition({ p: [0, 0, 0] })).toEqual({ x: 0, y: 0, z: 0 });
    expect(readPosition({ p: [0, 0] })).toBeNull();
    expect(readPosition({ p: [0, 0, Infinity] })).toBeNull();
    expect(readPosition({ p: [999, 0, 0] })).toBeNull();
    expect(readPosition('nope')).toBeNull();
  });

  it('checks interaction reach in 2D', () => {
    expect(withinReach({ x: 0, z: 0 }, { x: 3, z: 0 }, 3.2)).toBe(true);
    expect(withinReach({ x: 0, z: 0 }, { x: 3.5, z: 0 }, 3.2)).toBe(false);
  });

  it('rate limits a chatty client', () => {
    const limiter = new RateLimiter(3, 0);
    expect(limiter.take()).toBe(true);
    expect(limiter.take()).toBe(true);
    expect(limiter.take()).toBe(true);
    expect(limiter.take()).toBe(false);
  });
});
