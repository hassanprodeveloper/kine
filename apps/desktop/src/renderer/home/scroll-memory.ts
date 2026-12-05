// F6 (DUX-O4): Home unmounts when a film opens, so its scroll offset is held here for the session.
let top = 0;

export function saveHomeScroll(offset: number): void {
  top = Math.max(0, offset);
}

export function homeScroll(): number {
  return top;
}
