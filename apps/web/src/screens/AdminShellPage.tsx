import React, { lazy, Suspense, useState } from 'react';
import { Routes, Route, useLocation, Navigate } from 'react-router-dom';
import { useUser } from '@clerk/clerk-react';
import { UserRole } from '@gatimaan/shared';
import { ProtectedRoute } from '../components/auth/ProtectedRoute.js';
import { AdminSidebar } from '../components/admin/AdminSidebar.js';
import { AdminTopHeader } from '../components/admin/AdminTopHeader.js';
const AdminOverviewPage = lazy(() => import('./AdminOverviewPage.js').then((module) => ({ default: module.AdminOverviewPage })));
const QueueDesk = lazy(() => import('../components/admin/QueueDesk.js').then((module) => ({ default: module.QueueDesk })));
const ServicesManagement = lazy(() => import('../components/admin/ServicesManagement.js').then((module) => ({ default: module.ServicesManagement })));
const CountersManagement = lazy(() => import('../components/admin/CountersManagement.js').then((module) => ({ default: module.CountersManagement })));
const FootfallIntelligencePage = lazy(() => import('./FootfallIntelligencePage.js').then((module) => ({ default: module.FootfallIntelligencePage })));
const AdminAnalyticsPage = lazy(() => import('./AdminAnalyticsPage.js').then((module) => ({ default: module.AdminAnalyticsPage })));
const AdminPredictionsPage = lazy(() => import('./AdminPredictionsPage.js').then((module) => ({ default: module.AdminPredictionsPage })));
const AdminPlaceholderPage = lazy(() => import('./AdminPlaceholderPage.js').then((module) => ({ default: module.AdminPlaceholderPage })));

interface RouteMeta {
  title: string;
  description: string;
}

const ROUTE_META: Record<string, RouteMeta> = {
  '/admin': {
    title: 'GATIMAAN',
    description: 'Admin Command Centre',
  },
  '/admin/queue': {
    title: 'Queue Desk Cockpit',
    description: 'Operator desk workspace, citizen summoning, and live facilitation processing',
  },
  '/admin/services': {
    title: 'Services Management',
    description: 'Configure citizen facilitation services, prefixes, and average durations',
  },
  '/admin/counters': {
    title: 'Counters & Physical Desks',
    description: 'Manage physical service desks, operator sessions, and desk assignments',
  },
  '/admin/footfall': {
    title: 'Footfall Intelligence',
    description: 'Hourly citizen arrival patterns, congestion tracking, and volume logs',
  },
  '/admin/analytics': {
    title: 'Center SLA Analytics',
    description: 'Department service times, operator efficiency, and throughput benchmarks',
  },
  '/admin/predictions': {
    title: 'Predictive Demand Engine',
    description: 'AI-driven queue rush forecasting and automated desk staffing suggestions',
  },
  '/admin/settings': {
    title: 'Center & System Settings',
    description: 'Operational hours, security policies, and administrative preferences',
  },
};

function AdminOverviewGuard() {
  const { user } = useUser();
  const rawRole = (user?.publicMetadata as { role?: string })?.role;
  const isAdmin = rawRole?.toUpperCase() === UserRole.ADMIN;
  if (!isAdmin) {
    return <Navigate to="/admin/queue" replace />;
  }
  return <AdminOverviewPage />;
}

export function AdminShellPage() {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const location = useLocation();

  const currentMeta = ROUTE_META[location.pathname] || {
    title: 'Admin Control Center',
    description: 'GATIMAAN Government Queue Management System',
  };

  return (
    <div className="admin-workspace min-h-screen w-full flex flex-col font-sans antialiased text-slate-900">
      {/* Admin Top Header */}
      <AdminTopHeader
        title={currentMeta.title}
        description={currentMeta.description}
        onToggleMobileSidebar={() => setMobileSidebarOpen(!mobileSidebarOpen)}
      />

      {/* Main Shell: Sidebar + Content Column */}
      <div className="flex-1 flex min-w-0 w-full">
        {/* Persistent / Responsive Left Sidebar */}
        <AdminSidebar
          isOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />

        {/* Main Admin Content Column */}
        <div className="admin-content flex-1 flex flex-col min-w-0">
          {/* Routed Subpage Content */}
          <main id="admin-main-content" className="admin-main flex-1 p-4 sm:p-6 lg:p-8 focus:outline-none">
            <Suspense fallback={<div role="status" className="p-4 text-sm text-slate-600">Loading page...</div>}>
            <Routes>
              <Route index element={<AdminOverviewGuard />} />
              <Route path="queue" element={<QueueDesk />} />
              <Route path="queue-desk" element={<Navigate to="/admin/queue" replace />} />
              <Route path="queue-operations" element={<Navigate to="/admin/queue" replace />} />
              <Route
                path="services"
                element={
                  <ProtectedRoute allowedRoles={[UserRole.ADMIN]}>
                    <ServicesManagement />
                  </ProtectedRoute>
                }
              />
              <Route
                path="counters"
                element={
                  <ProtectedRoute allowedRoles={[UserRole.ADMIN]}>
                    <CountersManagement />
                  </ProtectedRoute>
                }
              />
              <Route
                path="footfall"
                element={
                  <ProtectedRoute allowedRoles={[UserRole.ADMIN]}>
                    <FootfallIntelligencePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="analytics"
                element={
                  <ProtectedRoute allowedRoles={[UserRole.ADMIN]}>
                    <AdminAnalyticsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="predictions"
                element={
                  <ProtectedRoute allowedRoles={[UserRole.ADMIN]}>
                    <AdminPredictionsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="settings"
                element={
                  <ProtectedRoute allowedRoles={[UserRole.ADMIN]}>
                    <AdminPlaceholderPage
                      title="Center & System Settings"
                      category="SYSTEM"
                      description="Center working hours configuration, service prefix masks, role-based operator permissions, and database backup controls."
                      upcomingPhase="Phase 3 System"
                      icon="⚙️"
                    />
                  </ProtectedRoute>
                }
              />
            </Routes>
            </Suspense>
          </main>

          {/* Admin Operational Footer */}
          <footer className="shrink-0 border-t border-slate-800 bg-slate-950 py-3.5 px-4 sm:px-6 lg:px-8 text-xs text-slate-300">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-2 max-w-[1440px] mx-auto w-full text-center sm:text-left">
              <span className="font-medium leading-relaxed">
                © 2026 Government of Madhya Pradesh · GATIMAAN Admin Operations
              </span>
              <span className="font-mono text-[11px] text-slate-400 shrink-0">
                v0.1.0 · Public Service Management Dept.
              </span>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}