import React, { useState } from 'react';
import { Routes, Route, useLocation, Navigate } from 'react-router-dom';
import { useUser } from '@clerk/clerk-react';
import { UserRole } from '@gatimaan/shared';
import { ProtectedRoute } from '../components/auth/ProtectedRoute.js';
import { AdminSidebar } from '../components/admin/AdminSidebar.js';
import { AdminTopHeader } from '../components/admin/AdminTopHeader.js';
import { AdminOverviewPage } from './AdminOverviewPage.js';
import { QueueDesk } from '../components/admin/QueueDesk.js';
import { ServicesManagement } from '../components/admin/ServicesManagement.js';
import { CountersManagement } from '../components/admin/CountersManagement.js';
import { AdminPlaceholderPage } from './AdminPlaceholderPage.js';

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
    <div className="min-h-screen w-full flex flex-col bg-[#D6CCC2] font-sans antialiased text-slate-900">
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
        <div className="flex-1 flex flex-col min-w-0 bg-[#D6CCC2]/40">
          {/* Routed Subpage Content */}
          <main id="admin-main-content" className="flex-1 p-4 sm:p-6 lg:p-8 focus:outline-none">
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
                    <AdminPlaceholderPage
                      title="Footfall Intelligence"
                      category="INSIGHT"
                      description="Real-time citizen arrival tracking, peak traffic volume analysis, and historical footfall heatmaps for Tehsil and Collectorate centers."
                      upcomingPhase="Phase 2 Analytics"
                      icon="👥"
                    />
                  </ProtectedRoute>
                }
              />
              <Route
                path="analytics"
                element={
                  <ProtectedRoute allowedRoles={[UserRole.ADMIN]}>
                    <AdminPlaceholderPage
                      title="Queue & SLA Analytics"
                      category="INSIGHT"
                      description="Detailed department throughput logs, operator resolution times, wait-time SLA compliance, and center performance dashboards."
                      upcomingPhase="Phase 2 Analytics"
                      icon="📈"
                    />
                  </ProtectedRoute>
                }
              />
              <Route
                path="predictions"
                element={
                  <ProtectedRoute allowedRoles={[UserRole.ADMIN]}>
                    <AdminPlaceholderPage
                      title="Predictive Demand Engine"
                      category="INSIGHT"
                      description="Machine learning forecasting models predicting expected rush hours, seasonal demand spikes, and proactive counter allocation."
                      upcomingPhase="Phase 4 AI Insights"
                      icon="🔮"
                    />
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