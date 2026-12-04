import { describe, expect, it } from 'vitest';
import { Mission, BREAKER_WINDOW_MS, CORE_COUNT } from '@lost-signal/shared';

const CODE = '4821';

describe('Mission state machine', () => {
  it('starts in the collect stage with the code hidden', () => {
    const mission = new Mission(CODE);
    expect(mission.stage).toBe('collect');
    expect(mission.coresPlaced).toBe(0);
    expect(mission.codeKnown).toBe(false);
    expect(mission.toNet().code).toBe('----');
    expect(mission.objectiveText()).toContain('0/3');
  });

  it('requires all three cores before breakers matter', () => {
    const mission = new Mission(CODE);
    expect(mission.setSwitch(0, true, 1000).ok).toBe(false);
    expect(mission.placeCore(0).ok).toBe(true);
    expect(mission.placeCore(0).ok).toBe(false);
    expect(mission.placeCore(1).ok).toBe(true);
    expect(mission.stage).toBe('collect');
    const last = mission.placeCore(2);
    expect(last.ok).toBe(true);
    expect(last.event).toBe('power');
    expect(mission.stage).toBe('power');
    expect(mission.coresPlaced).toBe(CORE_COUNT);
  });

  it('restores power when all breakers are flipped inside the window', () => {
    const mission = new Mission(CODE);
    for (let i = 0; i < CORE_COUNT; i++) mission.placeCore(i);
    const t = 10_000;
    expect(mission.setSwitch(0, true, t).ok).toBe(true);
    expect(mission.setSwitch(1, true, t + 3_000).ok).toBe(true);
    const last = mission.setSwitch(2, true, t + BREAKER_WINDOW_MS - 10);
    expect(last.ok).toBe(true);
    expect(last.event).toBe('power');
    expect(mission.powerOn).toBe(true);
    expect(mission.stage).toBe('control');
  });

  it('trips and resets when the breaker window expires', () => {
    const mission = new Mission(CODE);
    for (let i = 0; i < CORE_COUNT; i++) mission.placeCore(i);
    mission.setSwitch(0, true, 1_000);
    mission.setSwitch(1, true, 1_000 + BREAKER_WINDOW_MS - 100);
    const late = mission.setSwitch(2, true, 1_000 + BREAKER_WINDOW_MS + 5);
    expect(late.ok).toBe(false);
    expect(late.event).toBe('trip');
    expect(mission.stage).toBe('power');
    expect(mission.switches.some(Boolean)).toBe(false);
  });

  it('drops switches that are not completed before the window closes', () => {
    const mission = new Mission(CODE);
    for (let i = 0; i < CORE_COUNT; i++) mission.placeCore(i);
    mission.setSwitch(2, true, 5_000);
    mission.tick(5_000 + BREAKER_WINDOW_MS + 1);
    expect(mission.switches.every((s) => !s)).toBe(true);
    expect(mission.stage).toBe('power');
  });

  it('reveals the extraction code only once power is on', () => {
    const mission = new Mission(CODE);
    expect(mission.readControl().ok).toBe(false);
    for (let i = 0; i < CORE_COUNT; i++) mission.placeCore(i);
    mission.setSwitch(0, true, 1);
    mission.setSwitch(1, true, 2);
    mission.setSwitch(2, true, 3);
    const read = mission.readControl();
    expect(read.ok).toBe(true);
    expect(read.code).toBe(CODE);
    expect(mission.codeKnown).toBe(true);
    expect(mission.toNet().code).toBe(CODE);
  });

  it('rejects the wrong code and accepts the correct one', () => {
    const mission = new Mission(CODE);
    for (let i = 0; i < CORE_COUNT; i++) mission.placeCore(i);
    mission.setSwitch(0, true, 1);
    mission.setSwitch(1, true, 2);
    mission.setSwitch(2, true, 3);
    expect(mission.enterCode('0000').ok).toBe(false);
    expect(mission.extractionOpen).toBe(false);
    const ok = mission.enterCode(CODE);
    expect(ok.ok).toBe(true);
    expect(ok.event).toBe('door');
    expect(mission.extractionOpen).toBe(true);
    expect(mission.stage).toBe('extract');
  });

  it('only extracts when every living explorer is on the pad', () => {
    const mission = new Mission(CODE);
    for (let i = 0; i < CORE_COUNT; i++) mission.placeCore(i);
    mission.setSwitch(0, true, 1);
    mission.setSwitch(1, true, 2);
    mission.setSwitch(2, true, 3);
    mission.enterCode(CODE);
    expect(mission.evacuate(0, 2).ok).toBe(false);
    expect(mission.evacuate(1, 2).ok).toBe(false);
    const win = mission.evacuate(2, 2);
    expect(win.ok).toBe(true);
    expect(win.event).toBe('victory');
    expect(mission.stage).toBe('success');
    expect(mission.progress).toBe(1);
    expect(mission.objectiveText()).toContain('complete');
  });

  it('can fail the run and refuses to resolve twice', () => {
    const mission = new Mission(CODE);
    expect(mission.fail().ok).toBe(true);
    expect(mission.stage).toBe('failed');
    expect(mission.fail().ok).toBe(false);
    expect(mission.placeCore(0).ok).toBe(false);
    expect(mission.progress).toBeLessThan(1);
  });
});
