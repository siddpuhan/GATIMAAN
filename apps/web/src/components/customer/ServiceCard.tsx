import React from 'react';
import { BadgeIndianRupee, Baby, Bolt, ContactRound, FileBadge, FileHeart, Fingerprint, HandCoins, House, Map, ScrollText } from 'lucide-react';
import { ServiceDTO } from '@gatimaan/shared';
import { formatWaitTime } from './WaitTimeDisplay.js';
import { useLanguage } from '../../i18n/index.js';

interface ServiceCardProps {
  service: ServiceDTO;
  waitingCount?: number;
  estimatedWaitSeconds?: number | null;
  isIssuing: boolean;
  onIssueTicket: (serviceId: string) => void;
}

const serviceIcons: Record<string, typeof FileBadge> = {
  CAST: FileBadge,
  DOM: House,
  EWS: HandCoins,
  INC: BadgeIndianRupee,
  LAND: Map,
  BTH: Baby,
  DTH: FileHeart,
  ELEC: Bolt,
  AAD: Fingerprint,
  SAM: ContactRound,
};

export function ServiceCard({ service, waitingCount, estimatedWaitSeconds, isIssuing, onIssueTicket }: ServiceCardProps) {
  const { language, t, getServiceName, getServiceDescription } = useLanguage();
  const Icon = serviceIcons[service.code.toUpperCase()] ?? ScrollText;
  const translatedName = getServiceName(service);
  const primaryTitle = language === 'hi' ? translatedName : service.name;
  const secondaryTitle = translatedName !== service.name ? (language === 'hi' ? service.name : translatedName) : null;
  const description = getServiceDescription(service) || service.description || 'Public government service desk for digital token issuance.';
  const waitLabel = waitingCount !== undefined
    ? waitingCount === 0 ? t('services.noWaiting') : `${t('services.waitingCount', { count: String(waitingCount) })} · ${estimatedWaitSeconds != null ? `~${formatWaitTime(estimatedWaitSeconds)}` : `~${waitingCount * (service.avgDurationMinutes || 15)}m`}`
    : language === 'hi' ? `अनुमानित ${service.avgDurationMinutes} मि. / नागरिक` : `Est. ${service.avgDurationMinutes} min / citizen`;

  return (
    <article className="service-entry">
      <div className="service-entry-icon" aria-hidden="true"><Icon size={28} strokeWidth={1.7} /></div>
      <div className="service-entry-body">
        <div className="service-entry-meta"><span>{service.code}</span><span className={service.isActive ? 'service-open' : 'service-closed'}><i />{service.isActive ? t('common.queueOpen') : t('common.queueClosed')}</span></div>
        <h3>{primaryTitle}</h3>
        {secondaryTitle && <p className="service-entry-secondary">{secondaryTitle}</p>}
        <p className="service-entry-description">{description}</p>
        <div className="service-entry-footer"><span className="service-wait"><span aria-hidden="true">◷</span> {waitLabel}</span><button type="button" disabled={!service.isActive || isIssuing} onClick={() => onIssueTicket(service.id)} className="service-entry-action">{isIssuing ? t('services.generatingBtn') : t('services.getTokenBtn').replace(' →', '')} <span aria-hidden="true">↗︎</span></button></div>
      </div>
    </article>
  );
}
