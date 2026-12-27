import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { ClerkProvider } from '@clerk/clerk-react';
import { LanguageProvider } from './i18n/index.js';
import { App } from './App.js';
import './index.css';

const DEFAULT_CLERK_KEY =
  'pk_test_d29ya2luZy1kdWNrbGluZy00ODg5LmNsZXJrLmFjY291bnRzLmRldiQ';

const rawKey =
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY ||
  import.meta.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ||
  DEFAULT_CLERK_KEY;

const PUBLISHABLE_KEY =
  typeof rawKey === 'string' && rawKey.startsWith('pk_')
    ? rawKey
    : DEFAULT_CLERK_KEY;

const rootElement = document.getElementById('root');

if (rootElement) {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <ClerkProvider publishableKey={PUBLISHABLE_KEY}>
        <BrowserRouter>
          <LanguageProvider>
            <App />
          </LanguageProvider>
        </BrowserRouter>
      </ClerkProvider>
    </React.StrictMode>
  );
}
