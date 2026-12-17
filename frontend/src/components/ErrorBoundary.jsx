import { Component } from "react";
import { AlertTriangle } from "lucide-react";

/**
 * Catches a rendering error in one page so the rest of the app keeps working.
 * Pass a changing `resetKey` (the current path) to clear the error on navigation.
 */
export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("A page failed to render:", error, info.componentStack);
  }

  componentDidUpdate(previous) {
    if (previous.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="max-w-md mx-auto text-center py-16" role="alert">
        <AlertTriangle size={36} className="mx-auto text-amber-500 mb-3" />
        <h1 className="text-lg font-bold text-gray-900 dark:text-white">This page hit a problem</h1>
        <p className="text-sm text-gray-600 dark:text-slate-400 mt-1">
          The rest of the app is still working. Try again, or pick another page from the menu.
        </p>
        <button
          type="button"
          onClick={() => this.setState({ error: null })}
          className="mt-4 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700"
        >
          Try again
        </button>
      </div>
    );
  }
}
