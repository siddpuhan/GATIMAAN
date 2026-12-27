import React, { useState } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { UserRole } from '@gatimaan/shared';
import { ProtectedRoute } from './components/auth/ProtectedRoute.js';
import { CitizenHeader } from './components/citizen/CitizenHeader.js';
import { CitizenFooter } from './components/citizen/CitizenFooter.js';
import { LandingPage } from './pages/LandingPage.js';
import { CitizenServicesPage } from './pages/CitizenServicesPage.js';
import { TicketTrackingPage } from './pages/TicketTrackingPage.js';
import { SignInPage } from './pages/SignInPage.js';
import { SignUpPage } from './pages/SignUpPage.js';
import { AdminShellPage } from './pages/AdminShellPage.js';
import { getActiveTicketId } from './lib/ticketStorage.js';
import { LanguageSwitcher } from './components/citizen/LanguageSwitcher.js';
import { useLanguage } from './i18n/index.js';
import { setSocketTokenProvider } from './lib/socket.js';

/**
 * Consolidated redirect for legacy / convenience routes (/dashboard, /track, /ticket).
 * If the citizen has an active queue pass on this device, takes them straight to the live pass.
 * Otherwise, gracefully leads them to the Service Catalogue to find a service and get a token.
 */
function ActiveTokenRedirect() {
  const activeId = getActiveTicketId();
  if (activeId) {
    return <Navigate to={`/ticket/${activeId}`} replace />;
  }
  return <Navigate to="/services" replace />;
}

/**
 * CitizenLayout (Public Citizen Portal Layout):
 * Renders the Madhya Pradesh identity strip, tricolor accent, CitizenHeader,
 * main citizen content, and CitizenFooter.
 * Strictly isolated to public citizen routes only.
 */
function CitizenLayout({
  fontScale,
  setFontScale,
  highContrast,
  setHighContrast,
}: {
  fontScale: 'sm' | 'md' | 'lg';
  setFontScale: (scale: 'sm' | 'md' | 'lg') => void;
  highContrast: boolean;
  setHighContrast: (contrast: boolean) => void;
}) {
  const { t } = useLanguage();
  const fontScaleClass =
    fontScale === 'sm' ? 'text-scale-sm' : fontScale === 'lg' ? 'text-scale-lg' : 'text-scale-md';

  return (
    <div
      className={`min-h-screen bg-[#D6CCC2] flex flex-col font-sans text-slate-900 antialiased ${fontScaleClass} ${
        highContrast ? 'theme-high-contrast' : ''
      }`}
    >
      {/* 1. Skip to Main Content Link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:bg-slate-950 focus:text-white focus:rounded-lg focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-amber-400 font-bold text-xs"
      >
        {t('common.skipToMain')}
      </a>

      {/* 2. Top Government of Madhya Pradesh Identity Strip */}
      <div className="bg-slate-900 text-slate-100 text-xs py-2 px-4 sm:px-6 lg:px-8 xl:px-10 border-b border-slate-800">
        <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-3">
            {/* State Emblem Slot */}
            <div
              className="w-8 h-8 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center text-xs font-bold text-slate-300 shrink-0"
              title={t('common.emblemAria')}
              aria-label={t('common.emblemAria')}
            >
              <span className="font-serif">🏛️</span>
            </div>
            <div className="flex flex-col">
              <span className="font-bold text-slate-100 text-[11px] sm:text-xs">
                {t('common.stateGov')}
              </span>
              <span className="text-[10px] text-slate-400">
                {t('common.deptName')}
              </span>
            </div>
          </div>

          {/* Accessibility Controls & Language */}
          <div className="flex items-center gap-3 self-end sm:self-auto text-slate-300 text-[11px]">
            {/* Font Size Scaling */}
            <div
              className="flex items-center bg-slate-800 border border-slate-700 rounded-md p-0.5"
              role="group"
              aria-label={t('common.textSizeAria')}
            >
              <button
                type="button"
                onClick={() => setFontScale('sm')}
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                  fontScale === 'sm' ? 'bg-slate-700 text-white' : 'hover:text-white text-slate-300'
                }`}
                aria-label={t('common.decreaseFontAria')}
                title={t('common.decreaseFontAria')}
              >
                A-
              </button>
              <button
                type="button"
                onClick={() => setFontScale('md')}
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                  fontScale === 'md' ? 'bg-slate-700 text-white' : 'hover:text-white text-slate-300'
                }`}
                aria-label={t('common.standardFontAria')}
                title={t('common.standardFontAria')}
              >
                A
              </button>
              <button
                type="button"
                onClick={() => setFontScale('lg')}
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                  fontScale === 'lg' ? 'bg-slate-700 text-white' : 'hover:text-white text-slate-300'
                }`}
                aria-label={t('common.increaseFontAria')}
                title={t('common.increaseFontAria')}
              >
                A+
              </button>
            </div>

            {/* High Contrast Mode Toggle */}
            <button
              type="button"
              onClick={() => setHighContrast(!highContrast)}
              className={`px-2 py-1 bg-slate-800 border border-slate-700 rounded-md text-[10px] font-semibold transition cursor-pointer hover:text-white ${
                highContrast ? 'bg-slate-700 text-amber-300 border-amber-400/40' : 'text-slate-300'
              }`}
              aria-label="Toggle high contrast display mode"
              title="Toggle high contrast mode"
            >
              {highContrast ? t('common.standardContrast') : t('common.highContrast')}
            </button>

            <span className="text-slate-600 hidden md:inline">|</span>
            <LanguageSwitcher variant="strip" />
          </div>
        </div>
      </div>

      {/* Tricolor Accent Line */}
      <div
        className="h-[2.5px] w-full bg-gradient-to-r from-amber-600 via-slate-200 to-emerald-700 shrink-0"
        aria-hidden="true"
      />

      {/* 3. Citizen navigation header */}
      <CitizenHeader />

      {/* 4. Main Landmark Content Area */}
      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 w-full max-w-[1440px] mx-auto p-4 sm:p-6 lg:px-8 xl:px-10 lg:py-8 focus:outline-none"
      >
        <Outlet />
      </main>

      {/* 5. Citizen Footer */}
      <CitizenFooter />
    </div>
  );
}

export function App() {
  const { getToken, userId } = useAuth();
  setSocketTokenProvider(getToken, userId ?? null);
  // Accessibility Controls: Font Scale and High Contrast Mode
  const [fontScale, setFontScale] = useState<'sm' | 'md' | 'lg'>('md');
  const [highContrast, setHighContrast] = useState(false);

  return (
    <Routes>
      {/* 1. Public Citizen Routes wrapped in CitizenLayout */}
      <Route
        element={
          <CitizenLayout
            fontScale={fontScale}
            setFontScale={setFontScale}
            highContrast={highContrast}
            setHighContrast={setHighContrast}
          />
        }
      >
        <Route path="/" element={<LandingPage />} />
        <Route path="/services" element={<CitizenServicesPage />} />
        <Route path="/dashboard" element={<ActiveTokenRedirect />} />
        <Route path="/track" element={<ActiveTokenRedirect />} />
        <Route path="/ticket" element={<ActiveTokenRedirect />} />
        <Route path="/ticket/:id" element={<ProtectedRoute><TicketTrackingPage /></ProtectedRoute>} />
        <Route path="/tickets/:id" element={<ProtectedRoute><TicketTrackingPage /></ProtectedRoute>} />
        <Route path="/sign-in/*" element={<SignInPage />} />
        <Route path="/sign-up/*" element={<SignUpPage />} />
      </Route>

      {/* 2. Admin / Operator Portal Shell with persistent sidebar & nested routes (NO CitizenLayout or CitizenHeader) */}
      <Route
        path="/admin/*"
        element={
          <ProtectedRoute allowedRoles={[UserRole.ADMIN, UserRole.OPERATOR]}>
            <AdminShellPage />
          </ProtectedRoute>
        }
      />
    </Routes>
  );
}

export default App;
