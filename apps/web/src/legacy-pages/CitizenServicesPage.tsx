import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '@clerk/nextjs';
import { ArrowRight, Buildings, SpinnerGap, X } from '@phosphor-icons/react';
import { ServiceDTO, TicketDTO, ServiceUpdatedPayload } from '@gatimaan/shared';
import { ServiceGrid } from '../components/customer/ServiceGrid.js';
import { ActiveTicketBanner } from '../components/customer/ActiveTicketBanner.js';
import { useServicesSubscription } from '../hooks/useRealtime.js';
import { useOnSocketReconnect } from '../hooks/useSocketConnection.js';
import { AlertBanner } from '../components/ui/FeedbackStates.js';
import { Button } from '../components/ui/Button.js';
import {
  getActiveTicketId,
  setActiveTicketId,
  clearActiveTicketId,
  isActiveStatus,
} from '../lib/ticketStorage.js';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000';

export function CitizenServicesPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { isSignedIn, getToken } = useAuth();

  const [services, setServices] = useState<ServiceDTO[]>([]);
  const [isLoadingServices, setIsLoadingServices] = useState(true);
  const [servicesError, setServicesError] = useState<string | null>(null);

  const [activeTicket, setActiveTicket] = useState<TicketDTO | null>(null);
  const [isCheckingActiveTicket, setIsCheckingActiveTicket] = useState(true);

  // Modal and issuance state
  const [selectedServiceForConfirmation, setSelectedServiceForConfirmation] = useState<ServiceDTO | null>(null);
  const [isIssuing, setIsIssuing] = useState(false);
  const [issueError, setIssueError] = useState<string | null>(null);

  // 1. Fetch available services
  const fetchServices = useCallback(async () => {
    try {
      setIsLoadingServices(true);
      setServicesError(null);
      const res = await fetch(`${API_BASE}/api/services`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'Unable to retrieve available services');
      }
      const data: ServiceDTO[] = await res.json();
      setServices(data);
    } catch (err: unknown) {
      setServicesError(err instanceof Error ? err.message : 'Error fetching services');
    } finally {
      setIsLoadingServices(false);
    }
  }, []);

  // 2. Check for an active ticket in local storage
  const checkActiveTicket = useCallback(async () => {
    const storedId = getActiveTicketId();
    if (!storedId) {
      setIsCheckingActiveTicket(false);
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/api/tickets/${storedId}`);
      if (res.ok) {
        const ticketData: TicketDTO = await res.json();
        if (isActiveStatus(ticketData.status)) {
          setActiveTicket(ticketData);
        } else {
          clearActiveTicketId();
          setActiveTicket(null);
        }
      } else {
        clearActiveTicketId();
        setActiveTicket(null);
      }
    } catch {
      // Offline / network failure: retain stored ticket ID for later retry
    } finally {
      setIsCheckingActiveTicket(false);
    }
  }, []);

  useEffect(() => {
    fetchServices();
    checkActiveTicket();
  }, [fetchServices, checkActiveTicket]);

  // Reconnection recovery (Phase 14)
  const handleSocketReconnect = useCallback(() => {
    void fetchServices();
    void checkActiveTicket();
  }, [fetchServices, checkActiveTicket]);

  useOnSocketReconnect(handleSocketReconnect);

  // Handle URL query parameter serviceId for returning authenticated users
  useEffect(() => {
    const serviceIdParam = searchParams.get('serviceId');
    if (serviceIdParam && services.length > 0) {
      const matched = services.find((s) => s.id === serviceIdParam);
      if (matched && isSignedIn) {
        setSelectedServiceForConfirmation(matched);
      }
    }
  }, [searchParams, services, isSignedIn]);

  // Realtime Service Catalog Subscription (instant reflection when admin creates/edits/toggles services)
  const handleServiceUpdated = useCallback((payload: ServiceUpdatedPayload) => {
    if (!payload?.service) return;
    setServices((prev) => {
      const updated = payload.service;
      const exists = prev.some((s) => s.id === updated.id);

      if (!updated.isActive) {
        return prev.filter((s) => s.id !== updated.id);
      }

      if (exists) {
        return prev.map((s) => (s.id === updated.id ? updated : s));
      }

      return [...prev, updated].sort(
        (a, b) => a.priority - b.priority || a.code.localeCompare(b.code)
      );
    });
  }, []);

  useServicesSubscription(handleServiceUpdated);

  // 3. Initiate ticket issuance (auth check + confirmation modal)
  const handleInitiateIssueTicket = (serviceId: string) => {
    const service = services.find((s) => s.id === serviceId);
    if (!service) return;

    if (!isSignedIn) {
      // Preserve return URL with serviceId param for seamless return
      const redirectUrl = `/services?serviceId=${encodeURIComponent(serviceId)}`;
      navigate(`/sign-in?redirect_url=${encodeURIComponent(redirectUrl)}`);
      return;
    }

    // Citizen is authenticated: open confirmation dialog
    setIssueError(null);
    setSelectedServiceForConfirmation(service);
  };

  // 4. Cancel confirmation dialog
  const handleCloseConfirmation = () => {
    setSelectedServiceForConfirmation(null);
    setIssueError(null);
    if (searchParams.has('serviceId')) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('serviceId');
      setSearchParams(nextParams, { replace: true });
    }
  };

  // 5. Confirm and execute ticket issuance
  const handleConfirmIssueTicket = async () => {
    if (!selectedServiceForConfirmation) return;

    try {
      setIsIssuing(true);
      setIssueError(null);

      // Require Clerk token
      const token = await getToken();
      if (!token) {
        throw new Error('Authentication session expired. Please sign in again.');
      }

      const res = await fetch(`${API_BASE}/api/tickets/issue`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          serviceId: selectedServiceForConfirmation.id,
          priority: 1,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'Failed to issue token. Please try again.');
      }

      const createdTicket: TicketDTO = await res.json();

      // Persist active ticket ID for recovery across reloads
      setActiveTicketId(createdTicket.id);

      // Clean up search params
      if (searchParams.has('serviceId')) {
        const nextParams = new URLSearchParams(searchParams);
        nextParams.delete('serviceId');
        setSearchParams(nextParams, { replace: true });
      }

      setSelectedServiceForConfirmation(null);

      // Instant navigate to live ticket tracking pass with seeded state
      navigate(`/ticket/${createdTicket.id}`, {
        state: { initialTicket: createdTicket },
      });
    } catch (err: unknown) {
      setIssueError(err instanceof Error ? err.message : 'Failed to generate token');
    } finally {
      setIsIssuing(false);
    }
  };

  return (
    <div className="w-full space-y-10 pb-8 sm:space-y-14">
      {/* Breadcrumb Navigation */}
      <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink-soft)]">
        <Link to="/" className="transition hover:text-[var(--accent)]">
          Home
        </Link>
        <span>/</span>
        <span className="font-medium text-[var(--ink)]">Services Catalogue</span>
      </div>

      {/* Active Ticket Banner (if user already has a live pass) */}
      {!isCheckingActiveTicket && activeTicket && (
        <ActiveTicketBanner
          ticket={activeTicket}
          onDismiss={() => setActiveTicket(null)}
        />
      )}

      {/* Government Explainer & 3-Step Journey (Wide Banner) */}
      <section className="grid overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface-raised)] shadow-[var(--shadow)] lg:grid-cols-[1.2fr_0.8fr]">
        <div className="p-7 sm:p-10 lg:p-14">
          <p className="eyebrow">Service catalogue</p>
          <h1 className="mt-4 max-w-[13ch] text-4xl font-medium tracking-[-0.045em] text-[var(--ink)] sm:text-5xl">
            What can we help you with?
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-[var(--ink-soft)]">
            Choose a public service to receive a live digital token and an estimated arrival time.
          </p>
        </div>
        <div className="grid content-between gap-10 bg-[var(--accent)] p-7 text-[var(--accent-ink)] sm:p-10 lg:p-12">
          <Buildings size={42} weight="duotone" />
          <div className="grid gap-5">
            {[
              ['Choose', 'Select the service you need'],
              ['Confirm', 'Sign in and request your token'],
              ['Track', 'Follow the queue in real time'],
            ].map(([title, body]) => (
              <div key={title} className="border-b border-black/15 pb-5 last:border-0 last:pb-0">
                <p className="text-sm font-semibold">{title}</p>
                <p className="mt-1 text-xs leading-relaxed opacity-75">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Standalone Ticket Issuance Error Alert (if outside modal) */}
      {issueError && !selectedServiceForConfirmation && (
        <AlertBanner
          type="error"
          title="Token Issuance Failed"
          message={issueError}
          onClose={() => setIssueError(null)}
        />
      )}

      {/* Services Catalog Grid (3-column wide desktop layout) */}
      <section className="space-y-4">
        <ServiceGrid
          services={services}
          isLoading={isLoadingServices}
          error={servicesError}
          issuingServiceId={isIssuing ? selectedServiceForConfirmation?.id || null : null}
          onIssueTicket={handleInitiateIssueTicket}
          onRetry={fetchServices}
        />
      </section>

      {/* Citizen Facilitation Information */}
      <section className="pt-2">
        <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface-raised)] shadow-[var(--shadow-small)]">
          {/* Header */}
          <div className="border-b border-[var(--line)] p-5 sm:p-6">
            <h2 className="text-lg font-semibold tracking-tight text-[var(--ink)] sm:text-xl">
              Citizen Guidelines & Instructions
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ink-soft)] sm:text-sm">
              Important requirements for citizen facilitation at MP Online facilitation centers
            </p>
          </div>

          {/* Guideline Items */}
          <div className="divide-y divide-[var(--line)]">
            {/* 1. Keep Original Documents Ready */}
            <div className="p-5 sm:p-6 flex items-start gap-4">
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-none bg-[var(--accent-soft)] text-xs font-semibold text-[var(--accent)] sm:text-sm"
                aria-hidden="true"
              >
                1
              </div>
              <div className="max-w-4xl space-y-0.5">
                <h3 className="text-xs font-semibold text-[var(--ink)] sm:text-sm">
                  Keep Original Documents Ready:
                </h3>
                <p className="text-xs leading-relaxed text-[var(--ink-soft)] sm:text-sm">
                  Please have your original Aadhaar card, supporting identity documents, and application reference numbers available before your token is summoned.
                </p>
              </div>
            </div>

            {/* 2. Desk Summoning & Callouts */}
            <div className="p-5 sm:p-6 flex items-start gap-4">
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-none bg-[var(--accent-soft)] text-xs font-semibold text-[var(--accent)] sm:text-sm"
                aria-hidden="true"
              >
                2
              </div>
              <div className="max-w-4xl space-y-0.5">
                <h3 className="text-xs font-semibold text-[var(--ink)] sm:text-sm">
                  Desk Summoning & Callouts:
                </h3>
                <p className="text-xs leading-relaxed text-[var(--ink-soft)] sm:text-sm">
                  When your token is called, your pass will display the assigned counter number. Please proceed promptly to the designated desk.
                </p>
              </div>
            </div>

            {/* 3. Need Assistance? */}
            <div className="p-5 sm:p-6 flex items-start gap-4">
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-none bg-[var(--accent-soft)] text-xs font-semibold text-[var(--accent)] sm:text-sm"
                aria-hidden="true"
              >
                3
              </div>
              <div className="max-w-4xl space-y-0.5">
                <h3 className="text-xs font-semibold text-[var(--ink)] sm:text-sm">
                  Need Assistance?
                </h3>
                <p className="text-xs leading-relaxed text-[var(--ink-soft)] sm:text-sm">
                  Visit the center reception desk or contact the toll-free citizen helpline at <strong className="font-semibold text-[var(--ink)]">1800-233-0194</strong>.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Token Generation Confirmation Modal */}
      {selectedServiceForConfirmation && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--navy)]/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-title"
        >
          <div className="relative w-full max-w-lg space-y-5 rounded-2xl border border-[var(--line)] bg-[var(--surface-raised)] p-6 shadow-[var(--shadow)] sm:p-7">
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[var(--line)] pb-4">
              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                  <Buildings size={21} weight="duotone" />
                </div>
                <div>
                <h3 id="modal-title" className="text-lg font-semibold tracking-tight text-[var(--ink)]">
                    Confirm Queue Token
                  </h3>
                  <p className="text-xs text-[var(--ink-soft)]">
                    Review service details before issuing your queue pass
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCloseConfirmation}
                disabled={isIssuing}
                className="grid h-9 w-9 place-items-center rounded-lg text-[var(--ink-soft)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] disabled:opacity-50"
                aria-label="Close modal"
              >
                <X size={18} weight="bold" />
              </button>
            </div>

            {/* Service Summary Card */}
            <div className="space-y-3 rounded-xl border border-[var(--line)] bg-[var(--surface-muted)] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-base font-semibold text-[var(--ink)]">
                  {selectedServiceForConfirmation.name}
                </span>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-none text-xs font-mono font-medium bg-[var(--ink)] text-[var(--page)] border border-[var(--ink)]">
                  {selectedServiceForConfirmation.code}
                </span>
              </div>

              {selectedServiceForConfirmation.description && (
                <p className="text-xs text-[var(--ink-soft)] leading-relaxed">
                  {selectedServiceForConfirmation.description}
                </p>
              )}

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--line)] text-xs">
                <div className="bg-[var(--surface-raised)] p-2.5 rounded-none border border-[var(--line)]">
                  <span className="text-[10px] uppercase font-medium text-[var(--ink-soft)] block tracking-wider">
                    Est. Duration
                  </span>
                  <span className="font-semibold text-[var(--ink)] text-xs mt-0.5 block">
                    ~{selectedServiceForConfirmation.avgDurationMinutes} mins
                  </span>
                </div>
                <div className="bg-[var(--surface-raised)] p-2.5 rounded-none border border-[var(--line)]">
                  <span className="text-[10px] uppercase font-medium text-[var(--ink-soft)] block tracking-wider">
                    Queue Status
                  </span>
                  <span className="font-semibold text-[var(--positive)] text-xs mt-0.5 inline-flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--positive)] animate-pulse" />
                    Open & Active
                  </span>
                </div>
              </div>
            </div>

            {/* Explainer Note */}
            <p className="text-xs text-[var(--ink-soft)] bg-[var(--surface-muted)] border border-[var(--line)] p-3 rounded-xl leading-relaxed">
              <strong>Please Note:</strong> Confirming will register your position in the live dispatch queue. You will receive real-time updates on your phone as counters advance.
            </p>

            {/* Error inside modal if issuance failed */}
            {issueError && (
              <div className="p-3 bg-[var(--surface-muted)] border border-[var(--line)] rounded-xl text-xs text-[var(--danger)]">
                <strong>Error:</strong> {issueError}
              </div>
            )}

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-3 pt-2 border-t border-[var(--line)]">
              <Button
                type="button"
                variant="outline"
                onClick={handleCloseConfirmation}
                disabled={isIssuing}
                className="cursor-pointer text-xs px-4 py-2 text-[var(--ink-soft)] hover:bg-[var(--surface-muted)]"
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleConfirmIssueTicket}
                disabled={isIssuing}
                className="cursor-pointer text-xs font-medium px-5 py-2 bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-[var(--accent-ink)] shadow-[var(--shadow-small)] inline-flex items-center gap-2"
              >
                {isIssuing ? (
                  <>
                    <SpinnerGap size={16} className="animate-spin" />
                    <span>Issuing Token...</span>
                  </>
                ) : (
                  <>
                    <span>Confirm & Issue Token</span>
                    <ArrowRight size={16} weight="bold" />
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
