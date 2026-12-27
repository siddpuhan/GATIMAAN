import React from 'react';
import { ServiceDTO } from '@gatimaan/shared';
import { formatWaitTime } from './WaitTimeDisplay.js';
import { Button } from '../ui/Button.js';
import { useLanguage } from '../../i18n/index.js';

interface ServiceCardProps {
  service: ServiceDTO;
  waitingCount?: number;
  estimatedWaitSeconds?: number | null;
  isIssuing: boolean;
  onIssueTicket: (serviceId: string) => void;
}

export function ServiceCard({
  service,
  waitingCount,
  estimatedWaitSeconds,
  isIssuing,
  onIssueTicket,
}: ServiceCardProps) {
  const { language, t, getServiceName, getServiceDescription } = useLanguage();
  const isQueueOpen = service.isActive;

  const translatedName = getServiceName(service);
  const primaryTitle = language === 'hi' ? translatedName : service.name;
  const secondaryTitle = language === 'hi' ? (translatedName !== service.name ? service.name : null) : (translatedName !== service.name ? translatedName : null);
  const description = getServiceDescription(service) || service.description || 'Public government service desk for digital token issuance.';

  return (
    <div className="bg-white rounded-2xl border border-[#B8AEA4] p-5 sm:p-6 hover:border-slate-900 transition-all duration-200 flex flex-col justify-between group">
      <div>
        {/* Header: Prefix Identifier & Queue Availability */}
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="inline-flex items-center px-2.5 py-1 rounded-md text-[11px] font-mono font-bold bg-[#0B1220] text-white border border-[#0B1220] tracking-wider shadow-2xs">
            {language === 'hi' ? `प्रिफ़िक्स: ${service.prefix}` : `Prefix: ${service.prefix}`}
          </span>

          {isQueueOpen ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-300">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
              {t('common.queueOpen')}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-full border border-slate-300">
              <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
              {t('common.queueClosed')}
            </span>
          )}
        </div>

        {/* Primary Title */}
        <h3 className="text-base sm:text-lg font-black text-[#0B1730] group-hover:text-slate-950 transition-colors leading-snug">
          {primaryTitle}
        </h3>

        {/* Subtle Secondary Bilingual Subtitle */}
        {secondaryTitle && (
          <p className="text-xs text-slate-500 font-semibold mt-0.5 tracking-wide">
            {secondaryTitle}
          </p>
        )}

        {/* Description: Clean text wrapping without awkward truncation */}
        <p className="text-xs text-slate-600 mt-2.5 leading-relaxed min-h-[38px]">
          {description}
        </p>
      </div>

      {/* Metrics & Action Footer */}
      <div className="mt-5 pt-3.5 border-t border-slate-200 flex items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          {waitingCount !== undefined ? (
            waitingCount === 0 ? (
              <div className="text-xs font-semibold text-[#08634B] flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#0E8F6E]" />
                <span>{t('services.noWaiting')}</span>
              </div>
            ) : (
              <div className="text-xs text-slate-800">
                <span className="font-bold text-slate-950">
                  {t('services.waitingCount', { count: String(waitingCount) })}
                </span>
                <span className="text-slate-400 mx-1">•</span>
                <span className="text-slate-700 font-semibold">
                  {estimatedWaitSeconds !== undefined && estimatedWaitSeconds !== null
                    ? `~${formatWaitTime(estimatedWaitSeconds)} ${language === 'hi' ? 'प्रतीक्षा' : 'wait'}`
                    : `~${waitingCount * (service.avgDurationMinutes || 15)}${language === 'hi' ? 'मि. प्रतीक्षा' : 'm wait'}`}
                </span>
              </div>
            )
          ) : (
            <div className="text-xs text-slate-600 font-medium">
              {language === 'hi'
                ? `अनुमानित ~${service.avgDurationMinutes} मि. / नागरिक`
                : `Est. ${service.avgDurationMinutes} mins / citizen`}
            </div>
          )}
        </div>

        <Button
          variant="primary"
          size="sm"
          disabled={!isQueueOpen}
          isLoading={isIssuing}
          loadingText={t('services.generatingBtn')}
          onClick={() => onIssueTicket(service.id)}
          className="shrink-0 bg-[#0E8F6E] hover:bg-[#0c7a5e] text-white font-bold rounded-xl px-4 py-2 text-xs transition cursor-pointer"
        >
          <span>{t('services.getTokenBtn').replace(' →', '')}</span>
          <svg
            className="w-3.5 h-3.5"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth="2.5"
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
          </svg>
        </Button>
      </div>
    </div>
  );
}
