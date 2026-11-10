import { Component, type ReactNode } from 'react';
import { t } from '../i18n/en';

/** A render failure shows a plain message instead of a blank station screen. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (this.state.failed) {
      return (
        <div className="notice error" role="alert">
          {t('app.crashed')}
        </div>
      );
    }
    return this.props.children;
  }
}
