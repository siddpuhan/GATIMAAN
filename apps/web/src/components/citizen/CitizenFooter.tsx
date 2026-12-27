import React from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../../i18n/index.js';

/**
 * GATIMAAN Citizen Editorial Footer.
 *
 * Bold, modern, government-tech design with high-contrast pure black (#000000) canvas,
 * structured 3-column navigation, and an oversized edge-to-edge cropped "GATIMAAN"
 * brand mark at the bottom.
 */
export function CitizenFooter() {
  const { t } = useLanguage();

  return (
    <footer
      className="bg-black text-white pt-16 sm:pt-20 lg:pt-24 pb-0 mt-auto overflow-hidden relative border-t border-neutral-900 select-text"
      role="contentinfo"
      aria-label="Site Footer"
    >
      <div className="max-w-[1440px] mx-auto px-6 sm:px-8 lg:px-12 xl:px-16">
        {/* TOP SECTION: Editorial Heading (Left) + 3 Organized Navigation Columns (Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16">
          {/* Left Column: Heading & Department Attribution (~42% on desktop) */}
          <div className="lg:col-span-5 space-y-4">
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-black text-white tracking-tight leading-[1.1] max-w-md">
              {t('footer.stayConnected')}
            </h2>
            <p className="text-xs sm:text-sm text-neutral-400 font-normal leading-relaxed max-w-sm">
              {t('footer.stayConnectedSubtitle')}
            </p>

            <div className="pt-2">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-neutral-900 border border-neutral-800 text-[11px] text-neutral-300 font-medium">
                <span className="font-serif">🏛️</span>
                <span>{t('footer.linkDeptOwnership')}</span>
              </div>
            </div>
          </div>

          {/* Right Columns: 3 Navigation Categories (~58% on desktop) */}
          <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-8 sm:gap-10">
            {/* Column 1: SERVICES */}
            <div className="space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-widest text-neutral-400">
                {t('footer.colServices')}
              </h3>
              <ul className="space-y-2.5 text-xs font-medium text-neutral-200">
                <li>
                  <Link
                    to="/services"
                    className="hover:text-white transition-colors block py-0.5"
                  >
                    {t('footer.linkAllServices')}
                  </Link>
                </li>
                <li>
                  <Link
                    to="/services"
                    className="hover:text-white transition-colors block py-0.5"
                  >
                    {t('footer.linkRevenueLand')}
                  </Link>
                </li>
                <li>
                  <Link
                    to="/services"
                    className="hover:text-white transition-colors block py-0.5"
                  >
                    {t('footer.linkAadhaar')}
                  </Link>
                </li>
                <li>
                  <Link
                    to="/services"
                    className="hover:text-white transition-colors block py-0.5"
                  >
                    {t('footer.linkDomicile')}
                  </Link>
                </li>
              </ul>
            </div>

            {/* Column 2: EXPLORE */}
            <div className="space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-widest text-neutral-400">
                {t('footer.colExplore')}
              </h3>
              <ul className="space-y-2.5 text-xs font-medium text-neutral-200">
                <li>
                  <a
                    href="/#how-it-works"
                    className="hover:text-white transition-colors block py-0.5"
                  >
                    {t('footer.linkHowItWorks')}
                  </a>
                </li>
                <li>
                  <Link
                    to="/dashboard"
                    className="hover:text-white transition-colors block py-0.5"
                  >
                    {t('footer.linkTrackToken')}
                  </Link>
                </li>
                <li>
                  <Link
                    to="/services"
                    className="hover:text-white transition-colors block py-0.5"
                  >
                    {t('footer.linkQueueStatus')}
                  </Link>
                </li>
                <li>
                  <Link
                    to="/services"
                    className="hover:text-white transition-colors block py-0.5"
                  >
                    {t('footer.linkWayfinding')}
                  </Link>
                </li>
              </ul>
            </div>

            {/* Column 3: SUPPORT & POLICIES */}
            <div className="space-y-4 col-span-2 sm:col-span-1">
              <h3 className="text-xs font-bold uppercase tracking-widest text-neutral-400">
                {t('footer.colSupport')}
              </h3>
              <ul className="space-y-2.5 text-xs font-medium text-neutral-200">
                <li>
                  <span className="block text-white font-semibold py-0.5">
                    {t('footer.linkHelpline')}
                  </span>
                </li>
                <li>
                  <span className="text-neutral-400 text-[11px] block truncate">
                    support.gatimaan@mponline.gov.in
                  </span>
                </li>
                <li className="pt-1">
                  <span className="text-neutral-400 text-[11px] hover:text-white cursor-pointer transition-colors block">
                    {t('footer.terms')} · {t('footer.privacy')}
                  </span>
                </li>
                <li>
                  <span className="text-neutral-400 text-[11px] hover:text-white cursor-pointer transition-colors block">
                    {t('footer.accessibility')}
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </div>

        {/* MIDDLE META ROW: Legal & System Identity */}
        <div className="pt-10 sm:pt-14 pb-6 mt-12 sm:mt-16 border-t border-neutral-900 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-neutral-400 font-medium">
          <p>{t('footer.copyright')}</p>
          <p className="text-[11px] text-neutral-400 font-mono font-semibold">
            {t('footer.systemBadge')}
          </p>
        </div>
      </div>

      {/* OVERSIZED GATIMAAN WORDMARK: Heroic bottom visual ending with intentional viewport crop */}
      <div
        className="w-full overflow-hidden flex justify-center items-end pointer-events-none select-none -mb-3 sm:-mb-5 md:-mb-8 lg:-mb-10 xl:-mb-12"
        aria-hidden="true"
      >
        <div className="text-[17.5vw] font-black tracking-[-0.04em] text-white leading-[0.78] text-center w-full uppercase whitespace-nowrap transform translate-y-[6%]">
          GATIMAAN
        </div>
      </div>
    </footer>
  );
}
