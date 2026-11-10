import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from './ErrorBoundary';

function Broken(): never {
  throw new Error('render failed');
}

describe('ErrorBoundary', () => {
  afterEach(cleanup);

  it('shows its children normally', () => {
    render(
      <ErrorBoundary>
        <p>{'child'}</p>
      </ErrorBoundary>,
    );
    expect(screen.getByText('child')).toBeTruthy();
  });

  it('a render failure shows a message instead of a blank screen', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    // React reports the caught error through the window error event too; keep the run quiet.
    const quiet = (e: ErrorEvent) => e.preventDefault();
    window.addEventListener('error', quiet);
    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert').textContent).toBe(
      'The station screen stopped working. Reload the page to continue.',
    );
    window.removeEventListener('error', quiet);
    consoleError.mockRestore();
  });
});
