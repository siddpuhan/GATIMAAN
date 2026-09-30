import React, { useState, useEffect, useMemo } from 'react';
import {
  ServiceDTO,
  QueueUpdatedPayload,
  REALTIME_EVENTS,
  REALTIME_TOPICS,
} from '@gatimaan/shared';
import { ServiceCard } from './ServiceCard.js';
import { getSocket } from '../../lib/socket.js';
import { LoadingState, EmptyState, ErrorState } from '../ui/FeedbackStates.js';
import {
  Bank,
  Buildings,
  IdentificationBadge,
  Lightning,
  MagnifyingGlass,
  SquaresFour,
  X,
} from '@phosphor-icons/react';

interface ServiceGridProps {
  services: ServiceDTO[];
  isLoading: boolean;
  error: string | null;
  issuingServiceId: string | null;
  onIssueTicket: (serviceId: string) => void;
  onRetry: () => void;
}

interface CategoryDefinition {
  id: string;
  name: string;
  hindiName: string;
  description: string;
  codes: string[];
}

const CATEGORY_DEFINITIONS: CategoryDefinition[] = [
  {
    id: 'revenue',
    name: 'Revenue & Tehsil Services',
    hindiName: 'राजस्व एवं तहसील सेवाएं',
    description: 'Domicile, Income, Caste, EWS, and Land Record certifications',
    codes: ['DOM', 'INC', 'CAST', 'EWS', 'LAND', 'REV'],
  },
  {
    id: 'municipal',
    name: 'Municipal & Local Body Services',
    hindiName: 'नगर निगम एवं स्थानीय निकाय सेवाएं',
    description: 'Birth certificates, Death registrations, and urban local body facilitation',
    codes: ['BTH', 'DTH'],
  },
  {
    id: 'utility',
    name: 'Utility & Bill Payments',
    hindiName: 'उपयोगिता एवं बिल भुगतान',
    description: 'Electricity bill payments, civic utility facilitation, and fees',
    codes: ['ELEC'],
  },
  {
    id: 'citizen',
    name: 'Citizen & Identity Services',
    hindiName: 'नागरिक एवं पहचान सेवाएं',
    description: 'Samagra ID, Aadhaar biometric enrollment, e-KYC updates, and general citizen desks',
    codes: ['SAM', 'AAD', 'ADH'],
  },
];

function renderCategoryIcon(id: string, className = 'w-5 h-5') {
  switch (id) {
    case 'revenue':
      return <Bank className={className} weight="duotone" aria-hidden="true" />;
    case 'municipal':
      return <Buildings className={className} weight="duotone" aria-hidden="true" />;
    case 'utility':
      return <Lightning className={className} weight="duotone" aria-hidden="true" />;
    case 'citizen':
      return <IdentificationBadge className={className} weight="duotone" aria-hidden="true" />;
    default:
      return <SquaresFour className={className} weight="duotone" aria-hidden="true" />;
  }
}

export function ServiceGrid({
  services,
  isLoading,
  error,
  issuingServiceId,
  onIssueTicket,
  onRetry,
}: ServiceGridProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryTab, setSelectedCategoryTab] = useState<string>('all');
  const [telemetryMap, setTelemetryMap] = useState<
    Record<string, { waitingCount: number; estimatedWaitSeconds?: number | null }>
  >({});

  // Centralized Socket.IO queue subscription for all active services
  useEffect(() => {
    if (!services || services.length === 0) return;

    const socket = getSocket();

    const handleQueueUpdate = (payload: QueueUpdatedPayload) => {
      if (payload?.serviceId) {
        setTelemetryMap((prev) => ({
          ...prev,
          [payload.serviceId]: {
            waitingCount: payload.waitingCount,
            estimatedWaitSeconds: payload.estimatedWaitSeconds,
          },
        }));
      }
    };

    services.forEach((s) => {
      socket.emit(REALTIME_TOPICS.QUEUE_SUBSCRIBE, { serviceId: s.id });
    });

    socket.on(REALTIME_EVENTS.QUEUE_UPDATED, handleQueueUpdate);

    return () => {
      socket.off(REALTIME_EVENTS.QUEUE_UPDATED, handleQueueUpdate);
      services.forEach((s) => {
        socket.emit(REALTIME_TOPICS.QUEUE_UNSUBSCRIBE, { serviceId: s.id });
      });
    };
  }, [services]);

  const filteredServices = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return services;
    return services.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        s.prefix.toLowerCase().includes(q) ||
        (s.description && s.description.toLowerCase().includes(q))
    );
  }, [services, searchQuery]);

  // Group services by official department categories
  const groupedCategories = useMemo(() => {
    const knownCodesMap = new Set<string>();
    CATEGORY_DEFINITIONS.forEach((cat) => cat.codes.forEach((c) => knownCodesMap.add(c)));

    const result = CATEGORY_DEFINITIONS.map((cat) => {
      const catServices = filteredServices.filter((s) => cat.codes.includes(s.code));
      return {
        ...cat,
        services: catServices,
      };
    });

    // Capture any dynamic or unlisted services into Citizen Services category
    const unclassifiedServices = filteredServices.filter((s) => !knownCodesMap.has(s.code));
    if (unclassifiedServices.length > 0) {
      const citizenCat = result.find((c) => c.id === 'citizen');
      if (citizenCat) {
        citizenCat.services = [...citizenCat.services, ...unclassifiedServices];
      }
    }

    const available = result.filter((cat) => cat.services.length > 0);

    if (selectedCategoryTab === 'all') {
      return available;
    }

    return available.filter((cat) => cat.id === selectedCategoryTab);
  }, [filteredServices, selectedCategoryTab]);

  if (isLoading) {
    return <LoadingState message="Loading available services..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Unable to Load Services"
        message="We couldn't load the available services. Please check your connection and try again."
        onRetry={onRetry}
      />
    );
  }

  return (
    <div className="grid overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface-raised)] shadow-[var(--shadow-small)] lg:grid-cols-[17rem_1fr]">
      <aside className="border-b border-[var(--line)] bg-[var(--surface-muted)] p-5 lg:border-b-0 lg:border-r lg:p-6">
        <div className="lg:sticky lg:top-28">
          <p className="text-xs font-medium uppercase tracking-[0.12em] text-[var(--ink-soft)]">Find a service</p>
          <div className="relative mt-4">
            <input
              type="text"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search services"
              className="w-full rounded-none border border-[var(--line)] bg-[var(--surface-raised)] py-3 pl-10 pr-9 text-xs text-[var(--ink)] placeholder:text-[var(--ink-soft)] focus:border-[var(--accent-strong)]"
            />
            <MagnifyingGlass className="absolute left-3.5 top-3.5 text-[var(--ink-soft)]" size={16} />
            {searchQuery ? <button type="button" onClick={() => setSearchQuery('')} className="absolute right-3 top-3 grid h-5 w-5 place-items-center text-[var(--ink-soft)]" aria-label="Clear search"><X size={13} weight="bold" /></button> : null}
          </div>

          <nav className="mt-6 grid gap-1" aria-label="Service departments">
            <button type="button" onClick={() => setSelectedCategoryTab('all')} className={`flex items-center justify-between rounded-none px-3 py-2.5 text-left text-xs font-medium ${selectedCategoryTab === 'all' ? 'bg-[var(--ink)] text-[var(--page)]' : 'text-[var(--ink-soft)] hover:bg-[var(--surface-raised)] hover:text-[var(--ink)]'}`}>
              <span className="inline-flex items-center gap-2"><SquaresFour size={16} weight="duotone" />All services</span><span>{services.length}</span>
            </button>
            {CATEGORY_DEFINITIONS.map((category) => {
              const count = services.filter((service) => category.codes.includes(service.code)).length;
              if (count === 0) return null;
              return <button key={category.id} type="button" onClick={() => setSelectedCategoryTab(category.id)} className={`flex items-center justify-between rounded-none px-3 py-2.5 text-left text-xs font-medium ${selectedCategoryTab === category.id ? 'bg-[var(--ink)] text-[var(--page)]' : 'text-[var(--ink-soft)] hover:bg-[var(--surface-raised)] hover:text-[var(--ink)]'}`}><span className="inline-flex items-center gap-2">{renderCategoryIcon(category.id, 'w-4 h-4')}<span>{category.name.replace(' Services', '')}</span></span><span>{count}</span></button>;
            })}
          </nav>

          <div className="mt-8 hidden rounded-xl bg-[var(--accent-soft)] p-4 text-xs leading-relaxed text-[var(--ink-soft)] lg:block">
            A token holds your position while you travel to the service centre.
          </div>
        </div>
      </aside>

      <div className="p-5 sm:p-7 lg:p-9">
        <div className="mb-9 flex flex-col gap-3 border-b border-[var(--line)] pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div><h2 className="text-2xl font-medium tracking-[-0.035em] text-[var(--ink)] sm:text-3xl">Available services</h2><p className="mt-2 text-sm text-[var(--ink-soft)]">Select a service to request your live queue pass.</p></div>
          <p className="text-xs font-medium text-[var(--ink-soft)]">{filteredServices.length} results</p>
        </div>

        {groupedCategories.length === 0 ? (
          <EmptyState title="No matching services found" message={searchQuery ? `No services matching "${searchQuery}". Try another keyword.` : 'No services are available in this department.'} action={searchQuery || selectedCategoryTab !== 'all' ? { label: 'Reset filters', onClick: () => { setSearchQuery(''); setSelectedCategoryTab('all'); } } : undefined} />
        ) : (
          <div className="space-y-12">
            {groupedCategories.map((category) => (
              <section key={category.id} className="space-y-5">
                <div className="flex items-start gap-3">
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-none bg-[var(--accent-soft)] text-[var(--positive)]">{renderCategoryIcon(category.id, 'w-5 h-5')}</div>
                  <div><h3 className="text-xl font-semibold text-[var(--ink)]">{category.name}</h3><p className="mt-1 text-xs text-[var(--ink-soft)]"><span className="font-medium text-[var(--ink)]">{category.hindiName}</span> / {category.description}</p></div>
                </div>
                <div className="grid items-stretch gap-4 xl:grid-cols-2">
                  {category.services.map((service) => <ServiceCard key={service.id} service={service} waitingCount={telemetryMap[service.id]?.waitingCount} estimatedWaitSeconds={telemetryMap[service.id]?.estimatedWaitSeconds} isIssuing={issuingServiceId === service.id} onIssueTicket={onIssueTicket} />)}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
