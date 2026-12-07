import React from 'react';
import { ErrorPage } from '../pages/ErrorPage';

/**
 * React ErrorBoundary catching unexpected runtime UI exceptions and rendering
 * the themed Medicsys Pharmacy Custom Error Page.
 */
export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected interface error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <ErrorPage
          code="500"
          title="Something Went Wrong"
          message={this.state.errorMessage}
          onRetry={() => this.setState({ hasError: false, errorMessage: '' })}
        />
      );
    }

    return this.props.children;
  }
}
