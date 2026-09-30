import { Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { UserRole } from '@gatimaan/shared';
import { ProtectedRoute } from './components/auth/ProtectedRoute.js';
import { CitizenHeader } from './components/citizen/CitizenHeader.js';
import { CitizenFooter } from './components/citizen/CitizenFooter.js';
import { LandingPage } from './legacy-pages/LandingPage.js';
import { CitizenServicesPage } from './legacy-pages/CitizenServicesPage.js';
import { TicketTrackingPage } from './legacy-pages/TicketTrackingPage.js';
import { SignInPage } from './legacy-pages/SignInPage.js';
import { SignUpPage } from './legacy-pages/SignUpPage.js';
import { AdminShellPage } from './legacy-pages/AdminShellPage.js';
import { getActiveTicketId } from './lib/ticketStorage.js';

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
 * Renders the citizen navbar, main citizen content, and CitizenFooter.
 * Strictly isolated to public citizen routes only.
 */
function CitizenLayout() {
  return (
    <div className="citizen-app flex min-h-[100dvh] flex-col font-sans antialiased">
      {/* 1. Skip to Main Content Link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:bg-[var(--ink)] focus:text-[var(--page)] focus:rounded-xl focus:shadow-lg font-bold text-xs"
      >
        Skip to main content / मुख्य सामग्री पर जाएं
      </a>

      {/* 2. Single citizen navigation header */}
      <CitizenHeader />

      {/* 3. Main Landmark Content Area */}
      <main
        id="main-content"
        tabIndex={-1}
        className="page-shell flex-1 w-full focus:outline-none"
      >
        <Outlet />
      </main>

      {/* 4. Citizen Footer */}
      <CitizenFooter />
    </div>
  );
}

export function App() {
  return (
    <Routes>
      {/* 1. Public Citizen Routes wrapped in CitizenLayout */}
      <Route
        element={<CitizenLayout />}
      >
        <Route path="/" element={<LandingPage />} />
        <Route path="/services" element={<CitizenServicesPage />} />
        <Route path="/dashboard" element={<ActiveTokenRedirect />} />
        <Route path="/track" element={<ActiveTokenRedirect />} />
        <Route path="/ticket" element={<ActiveTokenRedirect />} />
        <Route path="/ticket/:id" element={<TicketTrackingPage />} />
        <Route path="/tickets/:id" element={<TicketTrackingPage />} />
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
