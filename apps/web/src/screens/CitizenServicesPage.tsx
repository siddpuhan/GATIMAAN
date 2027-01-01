import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { useAuth, useUser } from '@clerk/clerk-react';
import { ServiceDTO, TicketDTO, ServiceUpdatedPayload } from '@gatimaan/shared';
import { ServiceGrid } from '../components/customer/ServiceGrid.js';
import { AvailableAppointments, MyAppointments } from '../components/customer/Appointments.js';
import { useServicesSubscription } from '../hooks/useRealtime.js';
import { useOnSocketReconnect } from '../hooks/useSocketConnection.js';
import { AlertBanner } from '../components/ui/FeedbackStates.js';
import { useLanguage, hi as hiDict } from '../i18n/index.js';
import {
  setActiveTicketId,
} from '../lib/ticketStorage.js';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000';

export function CitizenServicesPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { isSignedIn, getToken } = useAuth();
  const { user } = useUser();
  const { t, language, getServiceName } = useLanguage();

  const [services, setServices] = useState<ServiceDTO[]>([]);
  const [isLoadingServices, setIsLoadingServices] = useState(true);
  const [servicesError, setServicesError] = useState<string | null>(null);

  // Modal and issuance state
  const [selectedServiceForConfirmation, setSelectedServiceForConfirmation] = useState<ServiceDTO | null>(null);
  const [contactEmail, setContactEmail] = useState('');
  const [isIssuing, setIsIssuing] = useState(false);
  const [issueError, setIssueError] = useState<string | null>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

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

  useEffect(() => {
    void fetchServices();
  }, [fetchServices]);

  // Reconnection recovery (Phase 14)
  const handleSocketReconnect = useCallback(() => {
    void fetchServices();
  }, [fetchServices]);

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

    // Citizen is authenticated: prefill contact details and open confirmation dialog
    setIssueError(null);
    setContactEmail(user?.primaryEmailAddress?.emailAddress || '');
    setSelectedServiceForConfirmation(service);
  };

  // 4. Cancel confirmation dialog
  const handleCloseConfirmation = useCallback(() => {
    setSelectedServiceForConfirmation(null);
    setIssueError(null);
    if (searchParams.has('serviceId')) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('serviceId');
      setSearchParams(nextParams, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Focus trap, Escape-to-close, and body scroll lock while modal is open
  useEffect(() => {
    if (!selectedServiceForConfirmation) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const panel = modalRef.current;
    const getFocusable = () =>
      panel
        ? Array.from(
            panel.querySelectorAll<HTMLElement>(
              'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]'
            )
          ).filter((el) => el.getClientRects().length > 0)
        : [];

    getFocusable()[0]?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isIssuing) {
        event.preventDefault();
        handleCloseConfirmation();
        return;
      }
      if (event.key !== 'Tab' || !panel) return;
      const items = getFocusable();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !panel.contains(document.activeElement))) {
        event.preventDefault();
        first?.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
      previousFocusRef.current?.focus();
    };
  }, [selectedServiceForConfirmation, isIssuing, handleCloseConfirmation]);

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
          ...(contactEmail.trim() ? { contactEmail: contactEmail.trim() } : {}),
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
    <div className="service-page w-full space-y-8 sm:space-y-10">
      {/* Breadcrumb Navigation */}
      <div className="flex items-center gap-2 text-xs text-slate-700 font-medium">
        <Link to="/" className="hover:text-slate-900 transition">
          {t('common.home')}
        </Link>
        <span>/</span>
        <span className="font-bold text-slate-900">{t('services.title')}</span>
      </div>

      <MyAppointments />

      <section className="service-intro" aria-labelledby="service-intro-title">
        <div>
          <span className="home-kicker">01 / {t('services.bannerBadge')}</span>
          <h1 id="service-intro-title">{t('services.title')}<span style={{ color: '#c8754d' }}>.</span></h1>
          <p>{t('services.subtitle')}</p>
        </div>
        <div className="service-intro-number" aria-hidden="true">GATIMAAN / SERVICES</div>
      </section>

      {/* Standalone Ticket Issuance Error Alert (if outside modal) */}
      {issueError && !selectedServiceForConfirmation && (
        <AlertBanner
          type="error"
          title={t('common.error')}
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
        <div className="citizen-guidelines bg-white border border-[#B8AEA4] rounded-2xl shadow-xs overflow-hidden">
          {/* Header */}
          <div className="p-5 sm:p-6 border-b border-slate-200">
            <h2 className="text-lg sm:text-xl font-bold text-[#0B1220] tracking-tight">
              {t('services.guidelinesTitle')}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 font-normal mt-0.5">
              {t('services.guidelinesSubtitle')}
            </p>
          </div>

          {/* Guideline Items */}
          <div className="divide-y divide-slate-200">
            {/* 1. Keep Original Documents Ready */}
            <div className="p-5 sm:p-6 flex items-start gap-4">
              <div
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#F8FAFC] border border-slate-300 text-[#0B1220] font-bold flex items-center justify-center shrink-0 text-xs sm:text-sm shadow-2xs"
                aria-hidden="true"
              >
                1
              </div>
              <div className="max-w-4xl space-y-0.5">
                <h3 className="text-xs sm:text-sm font-bold text-[#0B1220]">
                  {t('services.docReadyTitle')}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 font-normal leading-relaxed">
                  {t('services.docReadyDesc')}
                </p>
              </div>
            </div>

            {/* 2. Desk Summoning & Callouts */}
            <div className="p-5 sm:p-6 flex items-start gap-4">
              <div
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#F8FAFC] border border-slate-300 text-[#0B1220] font-bold flex items-center justify-center shrink-0 text-xs sm:text-sm shadow-2xs"
                aria-hidden="true"
              >
                2
              </div>
              <div className="max-w-4xl space-y-0.5">
                <h3 className="text-xs sm:text-sm font-bold text-[#0B1220]">
                  {t('services.summonTitle')}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 font-normal leading-relaxed">
                  {t('services.summonDesc')}
                </p>
              </div>
            </div>

            {/* 3. Need Assistance? */}
            <div className="p-5 sm:p-6 flex items-start gap-4">
              <div
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#F8FAFC] border border-slate-300 text-[#0B1220] font-bold flex items-center justify-center shrink-0 text-xs sm:text-sm shadow-2xs"
                aria-hidden="true"
              >
                3
              </div>
              <div className="max-w-4xl space-y-0.5">
                <h3 className="text-xs sm:text-sm font-bold text-[#0B1220]">
                  {t('services.assistTitle')}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 font-normal leading-relaxed">
                  {t('services.assistDesc')}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Token Generation Confirmation Modal */}
      {selectedServiceForConfirmation && (() => {
        const svc = selectedServiceForConfirmation;
        const codeUpper = (svc.code || '').trim().toUpperCase();
        const hindiName = hiDict.serviceCatalog[codeUpper]?.name || '';
        const docsList = svc.requiredDocuments
          ? svc.requiredDocuments.split('\n').map((item) => item.trim()).filter(Boolean)
          : [];
        const hasLocation = Boolean(svc.visitLocation?.trim());
        const hasHours = Boolean(svc.serviceHours?.trim());
        const hasAnyVisitInfo = docsList.length > 0 || hasLocation || hasHours;
        const isQueueOpen = svc.isActive;
        const isHi = language === 'hi';

        return (
          <div
            className="token-modal-overlay"
            role="presentation"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget && !isIssuing) {
                handleCloseConfirmation();
              }
            }}
          >
            <div
              ref={modalRef}
              className="token-modal-panel"
              role="dialog"
              aria-modal="true"
              aria-labelledby="modal-title"
            >
              {/* Sticky Header */}
              <header className="token-modal-header">
                <div className="token-modal-title-block">
                  <div className="token-modal-title-row">
                    <h3 id="modal-title" className="token-modal-title">
                      {svc.name || getServiceName(svc)}
                    </h3>
                    <span className="token-modal-code">{svc.code}</span>
                  </div>
                  {hindiName && (
                    <p className="token-modal-hi" lang="hi">
                      {hindiName}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleCloseConfirmation}
                  disabled={isIssuing}
                  className="token-modal-close"
                  aria-label={t('common.close')}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M18 6L6 18M6 6l12 12" />
                  </svg>
                </button>
              </header>

              {/* Scrollable Middle Content (single column) */}
              <div className="token-modal-body">
                {/* Two large figures side by side */}
                <div className="token-modal-metrics">
                  <div className="token-modal-metric">
                    <span className="token-modal-metric-label">
                      {isHi ? 'अनुमानित प्रतीक्षा' : 'Estimated wait'}
                    </span>
                    <strong className="token-modal-metric-value">
                      ~{svc.avgDurationMinutes} min
                    </strong>
                  </div>

                  <div className="token-modal-metric-divider" aria-hidden="true" />

                  <div className="token-modal-metric">
                    <span className="token-modal-metric-label">
                      {isHi ? 'कतार स्थिति' : 'Queue status'}
                    </span>
                    <strong className="token-modal-metric-value token-modal-status">
                      <span
                        className={`token-modal-status-dot ${isQueueOpen ? 'is-open' : 'is-closed'}`}
                        aria-hidden="true"
                      />
                      {isQueueOpen ? (isHi ? 'खुला' : 'Open') : (isHi ? 'बंद' : 'Closed')}
                    </strong>
                  </div>
                </div>

                {/* Before your visit */}
                <section className="token-modal-card" aria-labelledby="visit-preparation-title">
                  <h4 id="visit-preparation-title" className="token-modal-card-title">
                    {isHi ? 'आने से पहले तैयारी' : 'Before your visit'}
                  </h4>

                  {!hasAnyVisitInfo ? (
                    <p className="token-modal-empty-visit">
                      {isHi
                        ? 'दस्तावेज़ की आवश्यकताओं के लिए सेवा केंद्र से संपर्क करें।'
                        : 'Check document requirements with the service centre.'}
                    </p>
                  ) : (
                    <div className="token-modal-visit-list">
                      {docsList.length > 0 && (
                        <div className="token-modal-visit-item">
                          <svg className="token-modal-visit-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                            <path d="M14 2v6h6M8 13h8M8 17h5" />
                          </svg>
                          <div>
                            <span className="token-modal-visit-label">
                              {isHi ? 'ज़रूरी दस्तावेज़' : 'Documents'}
                            </span>
                            <ul className="token-modal-docs">
                              {docsList.map((item, index) => (
                                <li key={`${index}-${item}`}>{item}</li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      )}

                      {hasLocation && (
                        <div className="token-modal-visit-item">
                          <svg className="token-modal-visit-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z" />
                            <circle cx="12" cy="10" r="2.5" />
                          </svg>
                          <div>
                            <span className="token-modal-visit-label">
                              {isHi ? 'स्थान' : 'Location'}
                            </span>
                            <p className="token-modal-visit-text">{svc.visitLocation}</p>
                          </div>
                        </div>
                      )}

                      {hasHours && (
                        <div className="token-modal-visit-item">
                          <svg className="token-modal-visit-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <circle cx="12" cy="12" r="9" />
                            <path d="M12 7v5l3 2" />
                          </svg>
                          <div>
                            <span className="token-modal-visit-label">
                              {isHi ? 'समय' : 'Hours'}
                            </span>
                            <p className="token-modal-visit-text">{svc.serviceHours}</p>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {/* Collapsed Appointment Row */}
                <AvailableAppointments
                  serviceId={svc.id}
                  onBooked={handleCloseConfirmation}
                  collapsible
                  hi={isHi}
                />

                {/* Notification Email */}
                <div className="token-modal-card">
                  <label htmlFor="ticket-contact-email" className="token-modal-email-label">
                    {isHi ? 'सूचना के लिए ईमेल' : 'Email for updates'}
                  </label>
                  <input
                    id="ticket-contact-email"
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="citizen@example.com"
                    disabled={isIssuing}
                    className="token-modal-input"
                  />
                </div>

                {/* Plain muted note matching real email-only notification behavior */}
                <p className="token-modal-note">
                  {isHi
                    ? 'आप लाइव कतार में जुड़ेंगे। बारी आने पर हम आपको ईमेल भेजेंगे।'
                    : "You'll join the live queue. We'll email you when it's your turn."}
                </p>

                {/* Error inside modal if issuance failed */}
                {issueError && (
                  <div className="token-modal-error" role="alert">
                    <strong>{t('common.error')}:</strong> {issueError}
                  </div>
                )}
              </div>

              {/* Sticky Footer */}
              <footer className="token-modal-footer">
                <button
                  type="button"
                  onClick={handleCloseConfirmation}
                  disabled={isIssuing}
                  className="token-modal-cancel"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmIssueTicket}
                  disabled={isIssuing}
                  className="token-modal-submit"
                >
                  {isIssuing ? (
                    <>
                      <svg
                        className="token-modal-spinner"
                        xmlns="http://www.w3.org/2000/svg"
                        fill="none"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <circle
                          cx="12"
                          cy="12"
                          r="10"
                          stroke="currentColor"
                          strokeWidth="3.5"
                          opacity="0.28"
                        />
                        <path
                          fill="currentColor"
                          d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                        />
                      </svg>
                      <span>{t('services.generatingBtn')}</span>
                    </>
                  ) : (
                    <span>{isHi ? 'टोकन लें' : 'Get token'}</span>
                  )}
                </button>
              </footer>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
