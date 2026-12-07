import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DestinationShell } from './DestinationShell';

describe('DestinationShell (PL-61)', () => {
  it('the sidebar + is enabled on the Providers destination', () => {
    const html = renderToStaticMarkup(
      <DestinationShell destination="providers">
        <div />
      </DestinationShell>,
    );
    expect(html).toMatch(/aria-label="New film"(?![^>]*disabled)/);
  });
});
