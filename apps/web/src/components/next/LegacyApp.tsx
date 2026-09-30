'use client';

import { ClerkProvider } from '@clerk/nextjs';
import { BrowserRouter } from 'react-router-dom';
import { App } from '../../App.js';
import { ThemeProvider } from '../theme/ThemeProvider.js';

/**
 * Compatibility shell for the existing SPA while individual public and admin
 * pages are moved into App Router segments. Next owns document rendering,
 * assets, builds, and deployment from this point onward.
 */
export function LegacyApp() {
  return (
    <ClerkProvider>
      <ThemeProvider>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </ThemeProvider>
    </ClerkProvider>
  );
}
