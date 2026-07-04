/**
 * Shared layout constants for UI refresh v1.
 * Rollback: `git checkout ui-baseline-pre-refresh -- src/theme/layoutTokens.ts` and revert imports, or reset entire `src/` from that tag (see RESTORE_UI_BEFORE_REFRESH.txt).
 */
export const layout = {
  radiusCard: 22,
  radiusInner: 16,
  radiusPill: 999,
  cardBorder: 1,
  cardBorderStrong: 1.5,
} as const;
