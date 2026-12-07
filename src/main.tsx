import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

declare global {
  interface Window {
    gm_authFailure?: () => void;
  }
}

function dispatchGmpQuotaExceeded() {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
}

// Required Tier 1 Google Maps Platform Demo Quota Exceeded handler
window.gm_authFailure = () => {
  dispatchGmpQuotaExceeded();
};

const originalConsoleError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  try {
    const isQuotaError = args.some((arg) => {
      if (typeof arg === 'string') {
        return arg.includes('OverQuotaMapError') || arg.includes('QuotaExceededError');
      }
      if (arg && typeof arg === 'object') {
        const err = arg as { name?: unknown; code?: unknown; message?: unknown };
        const text = `${String(err.name ?? '')} ${String(err.code ?? '')} ${String(err.message ?? '')}`;
        return text.includes('OverQuotaMapError') || text.includes('QuotaExceededError');
      }
      return false;
    });
    if (isQuotaError) {
      dispatchGmpQuotaExceeded();
    }
  } catch {
    // Ignore console parsing issues
  }
  originalConsoleError(...args);
};

registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(<App />);
