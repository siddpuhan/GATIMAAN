import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, EnvelopeSimple, Phone, Timer } from '@phosphor-icons/react';
import { IndianFlag as BrandFlag } from '../brand/BrandMark.js';

export function CitizenFooter() {
  return (
    <footer className="mt-auto bg-[var(--navy)] px-4 py-10 text-slate-300 sm:px-6 lg:px-8 lg:py-14">
      <div className="mx-auto max-w-[1440px]">
        <div className="grid border-y border-white/10 lg:grid-cols-[1fr_1fr_1.35fr]">
          <nav aria-label="Footer navigation" className="py-10 lg:border-r lg:border-white/10 lg:pr-10">
            <p className="text-sm font-semibold text-white">Explore Gatimaan</p>
            <div className="mt-5 grid gap-2 text-sm text-slate-400">
              <Link to="/" className="transition hover:text-white">Home</Link>
              <Link to="/services" className="transition hover:text-white">Services</Link>
              <Link to="/track" className="transition hover:text-white">Track my token</Link>
              <a href="#how-it-works" className="transition hover:text-white">How it works</a>
              <span>Accessibility</span>
              <span>Help centre</span>
            </div>
          </nav>

          <div className="border-t border-white/10 py-10 lg:border-r lg:border-t-0 lg:border-white/10 lg:px-10">
            <p className="text-sm font-semibold text-white">Citizen support</p>
            <div className="mt-5 grid gap-3 text-sm text-slate-400">
              <p className="flex items-center gap-2"><Phone size={16} />1800-233-0194</p>
              <p className="flex items-start gap-2 break-all"><EnvelopeSimple size={16} className="mt-0.5 shrink-0" />support.gatimaan@mponline.gov.in</p>
              <p className="flex items-start gap-2"><Timer size={16} className="mt-0.5 shrink-0" />Monday to Saturday, 9:00 AM to 6:00 PM IST</p>
            </div>
          </div>

          <div className="border-t border-white/10 py-10 lg:border-t-0 lg:pl-10">
            <p className="text-sm font-semibold text-white">Government service</p>
            <div className="mt-5 flex items-start gap-3">
              <BrandFlag />
              <div>
                <p className="text-sm font-semibold text-white">Government of Madhya Pradesh</p>
                <p className="mt-1 text-xs text-slate-500">मध्य प्रदेश शासन</p>
              </div>
            </div>
            <p className="mt-5 max-w-md text-sm leading-relaxed text-slate-400">
              The official digital queue service for transparent, real-time citizen facilitation across Madhya Pradesh.
            </p>
          </div>
        </div>

        <div className="grid gap-8 border-b border-white/10 py-14 sm:py-16 lg:grid-cols-[1.25fr_0.75fr] lg:gap-16">
          <div>
            <p className="text-sm font-semibold text-slate-400">Get started with Gatimaan</p>
            <h2 className="mt-4 max-w-xl text-4xl font-medium leading-tight tracking-[-0.045em] text-white sm:text-5xl">
              Skip the waiting room.
            </h2>
            <Link
              to="/services"
              className="mt-7 inline-flex min-h-11 items-center gap-2 bg-white/10 px-5 text-sm font-semibold text-white transition hover:bg-white/15 active:scale-[0.98]"
            >
              Get a digital token <ArrowRight size={16} weight="bold" />
            </Link>
          </div>

          <div className="self-end lg:pb-1">
            <p className="text-sm leading-relaxed text-slate-400">
              Join a service queue online, keep your place, and arrive when your counter is ready.
            </p>
          </div>
        </div>

        <div className="grid gap-8 py-8 text-[11px] text-slate-500 lg:grid-cols-[1fr_auto_1fr] lg:items-end lg:gap-10">
          <div className="flex flex-wrap gap-x-6 gap-y-2 lg:max-w-md">
            <span>Terms of use</span>
            <span>Privacy policy</span>
            <span>Grievances</span>
            <span>Sitemap</span>
          </div>

          <div className="flex items-center gap-3 lg:justify-center">
            <BrandFlag />
            <div>
              <p className="text-2xl font-semibold tracking-[-0.04em] text-white">Gatimaan</p>
              <p className="mt-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-500">Smart citizen queue</p>
            </div>
          </div>

          <div className="lg:text-right">
            <p>© {new Date().getFullYear()} Government of Madhya Pradesh.</p>
            <p className="mt-1">All rights reserved.</p>
          </div>
        </div>

        <p className="border-t border-white/10 pt-5 text-[11px] text-slate-500">
          Content maintained by the Public Service Management Department.
        </p>
      </div>
    </footer>
  );
}
