// One place for "is an overlay open" (A-U10-7). Same selectors the screens used inline; alertdialog does not count (A-U7-T04-1).
export const dialogOpen = (doc: Document = document): boolean => doc.querySelector('[role="dialog"]') !== null;
export const dialogOrMenuOpen = (doc: Document = document): boolean => doc.querySelector('[role="dialog"], [role="menu"]') !== null;
