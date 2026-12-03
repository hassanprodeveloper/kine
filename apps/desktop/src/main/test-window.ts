/**
 * Owner hotfix: test builds (compile-time `__KINE_TEST_MODE__`) never show or focus the window and, on macOS,
 * stay out of the Dock, so parallel e2e/behavior runs do not steal focus. `KINE_SHOW_WINDOW=1` opts back in.
 * Release builds (testMode false) never hide, i.e. today's behaviour.
 */
export function shouldHideWindow(testMode: boolean, env: Record<string, string | undefined>): boolean {
  return testMode && env['KINE_SHOW_WINDOW'] !== '1';
}
