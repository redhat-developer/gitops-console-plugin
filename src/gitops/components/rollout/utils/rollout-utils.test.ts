import { isDeploying, matchesSelectedStatusPhase, RolloutStatus } from './rollout-utils';

describe('isDeploying', () => {
  it('returns true for Progressing', () => {
    expect(isDeploying({ status: { phase: 'Progressing' } } as any)).toMatchInlineSnapshot(`true`);
  });

  it('returns true for Paused', () => {
    expect(isDeploying({ status: { phase: 'Paused' } } as any)).toMatchInlineSnapshot(`true`);
  });

  it('returns false for Healthy', () => {
    expect(isDeploying({ status: { phase: 'Healthy' } } as any)).toMatchInlineSnapshot(`false`);
  });

  it('returns false for undefined status', () => {
    expect(isDeploying(undefined)).toMatchInlineSnapshot(`false`);
  });

  it('returns false for missing phase', () => {
    expect(isDeploying({ status: {} } as any)).toMatchInlineSnapshot(`false`);
  });
});

describe('matchesSelectedStatusPhase', () => {
  it('passes all rows when nothing is selected', () => {
    expect(matchesSelectedStatusPhase([], RolloutStatus.Healthy)).toBe(true);
    expect(matchesSelectedStatusPhase(undefined, undefined)).toBe(true);
    expect(matchesSelectedStatusPhase([], undefined)).toBe(true);
  });

  it('keeps rows whose phase is in the selection', () => {
    expect(
      matchesSelectedStatusPhase([RolloutStatus.Healthy], RolloutStatus.Healthy),
    ).toBe(true);
    expect(
      matchesSelectedStatusPhase(
        [RolloutStatus.Healthy, RolloutStatus.Degraded],
        RolloutStatus.Degraded,
      ),
    ).toBe(true);
  });

  it('excludes rows with a different phase', () => {
    expect(
      matchesSelectedStatusPhase([RolloutStatus.Healthy], RolloutStatus.Progressing),
    ).toBe(false);
  });

  it('excludes rows with a missing phase when a status is selected', () => {
    expect(matchesSelectedStatusPhase([RolloutStatus.Healthy], undefined)).toBe(false);
    expect(matchesSelectedStatusPhase([RolloutStatus.Healthy], '')).toBe(false);
  });
});
