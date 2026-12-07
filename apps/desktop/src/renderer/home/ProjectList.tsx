/** The thrown value's message, or a generic fallback (errors arrive as `KineRequestError`). */
export function messageOf(err: unknown): string {
  return err instanceof Error && err.message !== '' ? err.message : 'Something went wrong';
}

/** `project.open` answers a stale lock from another host with a message ending "Open anyway?" (10 §9). */
export function isTakeOverQuestion(err: unknown): boolean {
  return err instanceof Error && (err as { code?: string }).code === 'locked' && err.message.endsWith('Open anyway?');
}
