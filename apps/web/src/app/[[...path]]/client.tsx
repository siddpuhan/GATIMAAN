'use client';

import dynamic from 'next/dynamic';

const ClientLegacyApp = dynamic(
  () => import('../../components/next/LegacyApp.js').then((module) => module.LegacyApp),
  {
    ssr: false,
    loading: () => (
      <main className="flex min-h-[100dvh] items-center justify-center bg-[var(--page)]">
        <p className="text-sm font-semibold text-[var(--ink-soft)]">Loading GATIMAAN...</p>
      </main>
    ),
  }
);

export function ClientOnly() {
  return <ClientLegacyApp />;
}
