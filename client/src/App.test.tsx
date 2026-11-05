import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('App shell', () => {
  it('renders the placeholder station shell', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'WeighingMS station' })).toBeTruthy();
  });

  it('contains no seeded scenario data (all data must come from the API)', () => {
    const { container } = render(<App />);
    expect(container.textContent).not.toMatch(/B-2418\d|SO-99\d\d|DYE-\d{4}|Teal 4C/);
  });
});
