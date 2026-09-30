import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { SignIn } from '@clerk/nextjs';
import { ClockCountdown, ShieldCheck } from '@phosphor-icons/react';

export function SignInPage() {
  const [searchParams] = useSearchParams();
  const redirectUrl = searchParams.get('redirect_url') || searchParams.get('redirect') || undefined;

  return (
    <div className="grid min-h-[68dvh] overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface-raised)] shadow-[var(--shadow)] lg:grid-cols-[0.9fr_1.1fr]">
      <div className="hidden bg-[var(--accent)] p-10 text-[var(--accent-ink)] lg:flex lg:flex-col lg:justify-between">
        <ShieldCheck size={42} weight="duotone" />
        <div>
          <p className="max-w-[12ch] text-5xl font-black tracking-[-0.05em]">Your queue pass stays with you.</p>
          <p className="mt-5 max-w-sm text-sm leading-relaxed opacity-75">Sign in to request a token, recover it on another device, and receive live counter updates.</p>
        </div>
      </div>
      <div className="grid place-items-center p-5 sm:p-10">
        <div className="w-full max-w-md">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <ClockCountdown size={24} className="text-[var(--accent)]" />
            <p className="font-extrabold text-[var(--ink)]">Sign in to continue</p>
          </div>
          <SignIn
            routing="path"
            path="/sign-in"
            signUpUrl={`/sign-up${redirectUrl ? `?redirect_url=${encodeURIComponent(redirectUrl)}` : ''}`}
            forceRedirectUrl={redirectUrl}
            fallbackRedirectUrl={redirectUrl || '/'}
            appearance={{ variables: { colorPrimary: '#087e57', borderRadius: '0.75rem' } }}
          />
        </div>
      </div>
    </div>
  );
}
