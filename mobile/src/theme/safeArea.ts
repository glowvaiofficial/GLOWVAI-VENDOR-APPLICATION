/**
 * Top padding for a screen header. Always the safe-area inset the system reports: it is the status bar height when the
 * window draws under the status bar (Android after the app is reopened, notches on iOS) and 0 when the window already
 * starts below it, so the title never overlaps the clock and no blank band is added. Pure, unit tested.
 */
export function headerTopInset(insetTop: number | null | undefined): number {
  return typeof insetTop === 'number' && Number.isFinite(insetTop) && insetTop > 0 ? Math.ceil(insetTop) : 0;
}
