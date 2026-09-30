import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BellRinging,
  CheckCircle,
  ClockCountdown,
  DeviceMobile,
  MapPin,
  Pause,
  Play,
  ShieldCheck,
  Sparkle,
  Ticket,
  UsersThree,
} from '@phosphor-icons/react';

const FAQS = [
  ['Do I need to install an app?', 'No. GATIMAAN works directly in your browser on mobile and desktop.'],
  ['How will I know when to arrive?', 'Your live pass shows your position, estimated wait, and assigned counter.'],
  ['Does a digital token cost anything?', 'No. Issuing and tracking a GATIMAAN token is free for citizens.'],
];

export function LandingPage() {
  const [servingToken, setServingToken] = useState('DOM-104');
  const [waitingQueue, setWaitingQueue] = useState(['DOM-105', 'DOM-106', 'DOM-107', 'DOM-108']);
  const [completedCount, setCompletedCount] = useState(43);
  const [tokenCounter, setTokenCounter] = useState(109);
  const [isAdvancing, setIsAdvancing] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const advanceQueue = useCallback(() => {
    if (isAdvancing) return;
    setIsAdvancing(true);
    timeoutRef.current = setTimeout(() => {
      setWaitingQueue((current) => {
        const [nextServing = 'DOM-105', ...remaining] = current;
        setServingToken(nextServing);
        setCompletedCount((count) => count + 1);
        setTokenCounter((count) => count + 1);
        return [...remaining, `DOM-${tokenCounter}`];
      });
      setIsAdvancing(false);
    }, 360);
  }, [isAdvancing, tokenCounter]);

  useEffect(() => {
    if (!isPlaying) return undefined;
    timerRef.current = setInterval(advanceQueue, 3600);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [advanceQueue, isPlaying]);

  useEffect(() => () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
  }, []);

  return (
    <div className="-mx-[clamp(1.25rem,2.8vw,2.5rem)] -my-[clamp(1.25rem,2.8vw,2.5rem)] overflow-hidden">
      <section className="px-6 pb-10 pt-16 sm:px-10 sm:pb-14 sm:pt-24 lg:px-16">
        <div className="mx-auto max-w-[1180px]">
          <div className="reveal-up max-w-4xl">
            <p className="eyebrow"><Sparkle size={15} weight="fill" />Public services, on your time</p>
            <h1 className="mt-6 max-w-[14ch] text-4xl font-medium leading-[0.98] tracking-[-0.055em] text-[var(--ink)] sm:text-5xl lg:text-6xl">
              Public services. No waiting room.
            </h1>
            <p className="mt-7 max-w-xl text-base leading-relaxed text-[var(--ink-soft)] sm:text-lg">
              Join a queue online, follow your live position, and arrive when your counter is ready.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link to="/services" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[var(--ink)] px-6 text-sm font-extrabold text-[var(--page)] transition hover:-translate-y-1 active:scale-[0.98]">
                Get a digital token <ArrowRight size={17} weight="bold" />
              </Link>
              <a href="#how-it-works" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] px-6 text-sm font-bold text-[var(--ink)] transition hover:-translate-y-1 hover:bg-[var(--surface-muted)] active:scale-[0.98]">
                See how it works
              </a>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-[var(--accent)] px-4 pb-16 pt-5 sm:px-8 sm:pb-20 lg:px-12">
        <div className="mx-auto max-w-[1180px] overflow-hidden rounded-2xl bg-[var(--surface-raised)] shadow-[0_24px_70px_rgb(0_0_0/0.18)]">
          <div className="flex h-10 items-center gap-2 bg-[var(--surface-muted)] px-4">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
            <span className="ml-auto text-[10px] font-bold text-[var(--ink-soft)]">Live service preview</span>
          </div>

          <div className="grid min-h-[34rem] lg:grid-cols-[15rem_1fr]">
            <aside className="hidden bg-[var(--navy)] p-5 text-slate-300 lg:block">
              <div className="flex items-center gap-2 text-sm font-black text-white"><Ticket size={19} weight="duotone" />GATIMAAN</div>
              <nav className="mt-8 grid gap-1 text-xs font-semibold">
                <span className="rounded-xl bg-white/12 px-3 py-2.5 text-white">Live queue</span>
                <span className="px-3 py-2.5 text-slate-400">My token</span>
                <span className="px-3 py-2.5 text-slate-400">Notifications</span>
                <span className="px-3 py-2.5 text-slate-400">Service centre</span>
              </nav>
              <div className="mt-10 rounded-xl bg-white/5 p-3 text-[11px] leading-relaxed text-slate-400">
                Queue updates are simulated here. Real passes sync with the service centre.
              </div>
            </aside>

            <div className="p-5 sm:p-8 lg:p-10">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-xs font-bold text-[var(--ink-soft)]">Domicile certificate</p>
                  <h2 className="mt-1 text-3xl font-medium tracking-[-0.04em] text-[var(--ink)]">Live queue overview</h2>
                </div>
                <div className="inline-flex w-fit items-center gap-2 rounded-xl bg-[var(--positive-soft)] px-3 py-2 text-xs font-bold text-[var(--positive)]">
                  <span className="h-2 w-2 animate-citizen-pulse rounded-full bg-[var(--positive)]" />Connected
                </div>
              </div>

              <div className="mt-8 grid gap-4 md:grid-cols-[1.15fr_0.85fr]">
                <div className="rounded-2xl bg-[var(--navy)] p-6 text-white sm:p-8">
                  <p className="text-xs font-bold text-slate-400">Now serving</p>
                  <p className={`mt-2 font-mono text-5xl font-black tracking-tight transition sm:text-6xl ${isAdvancing ? 'translate-y-1 opacity-50' : ''}`}>{servingToken}</p>
                  <div className="mt-8 flex items-end justify-between pt-5">
                    <div><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Proceed to</p><p className="mt-1 font-extrabold">Counter 02</p></div>
                    <MapPin size={28} weight="duotone" className="text-[var(--accent)]" />
                  </div>
                </div>
                <div className="grid content-between rounded-2xl bg-[var(--lavender)] p-6 text-[var(--ink)]">
                  <div><p className="text-xs font-bold opacity-60">Citizens served</p><p className="mt-2 text-5xl font-black tracking-tight">{completedCount}</p></div>
                  <p className="mt-8 text-xs leading-relaxed opacity-70">The queue advances automatically every few seconds.</p>
                </div>
              </div>

              <div className="mt-4 rounded-2xl bg-[var(--surface-muted)] p-4 sm:p-5">
                <div className="mb-4 flex items-center justify-between"><p className="text-xs font-extrabold text-[var(--ink)]">Waiting next</p><p className="text-xs text-[var(--ink-soft)]">About 3 min per token</p></div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {waitingQueue.map((token, index) => (
                    <div key={token} className={`rounded-xl p-3 transition duration-500 ${index === 0 ? 'border border-[var(--accent-strong)] bg-[var(--accent-soft)]' : 'bg-[var(--surface-raised)]'} ${isAdvancing ? '-translate-x-2 opacity-60' : ''}`}>
                      <span className="text-[10px] font-bold text-[var(--ink-soft)]">{index === 0 ? 'Next' : `+${index}`}</span>
                      <span className="mt-1 block font-mono text-sm font-black text-[var(--ink)]">{token}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-4 flex justify-end gap-2">
                  <button type="button" onClick={() => setIsPlaying((value) => !value)} className="grid h-10 w-10 place-items-center bg-[var(--surface-raised)] text-[var(--ink)] active:scale-95" aria-label={isPlaying ? 'Pause queue demo' : 'Play queue demo'}>
                    {isPlaying ? <Pause size={16} weight="fill" /> : <Play size={16} weight="fill" />}
                  </button>
                  <button type="button" onClick={advanceQueue} disabled={isAdvancing} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--ink)] px-4 text-xs font-extrabold text-[var(--page)] active:scale-[0.98] disabled:opacity-60">
                    Advance queue <ArrowRight size={15} weight="bold" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="how-it-works" className="px-6 py-20 sm:px-10 sm:py-28 lg:px-16">
        <div className="mx-auto max-w-[1180px]">
          <h2 className="max-w-[18ch] text-4xl font-medium tracking-[-0.05em] text-[var(--ink)] sm:text-6xl">The queue moves. Your day does too.</h2>
          <div className="mt-14 grid border border-[var(--line)] lg:grid-cols-2">
            <div className="grid divide-y divide-[var(--line)]">
              {[
                ['Choose a service', 'Browse the public-service catalogue from any device.', DeviceMobile],
                ['Keep your place', 'See your live position and expected wait without standing on-site.', ClockCountdown],
                ['Arrive when called', 'Receive the counter assignment when staff are ready for you.', BellRinging],
              ].map(([title, body, Icon]) => {
                const FeatureIcon = Icon as typeof DeviceMobile;
                return <div key={title as string} className="grid grid-cols-[auto_1fr] gap-4 p-6 sm:p-8"><FeatureIcon size={24} weight="duotone" className="text-[var(--positive)]" /><div><h3 className="font-extrabold text-[var(--ink)]">{title as string}</h3><p className="mt-2 max-w-md text-sm leading-relaxed text-[var(--ink-soft)]">{body as string}</p></div></div>;
              })}
            </div>
            <div className="grid min-h-[28rem] place-items-center bg-[var(--sky)] p-6 sm:p-10">
              <div className="w-full max-w-sm rounded-2xl border border-[var(--line)] bg-[var(--surface-raised)] p-5 shadow-[var(--shadow)]">
                <p className="text-xs font-bold text-[var(--ink-soft)]">Your live place</p>
                <div className="mt-4 flex items-end justify-between"><p className="text-6xl font-black tracking-[-0.06em] text-[var(--ink)]">#4</p><p className="pb-2 text-sm font-bold text-[var(--positive)]">About 9 min</p></div>
                <div className="mt-5 grid grid-cols-3 gap-2">
                  <span className="h-2 rounded-full bg-[var(--accent)]" /><span className="h-2 rounded-full bg-[var(--accent)]" /><span className="h-2 rounded-full bg-[var(--line)]" />
                </div>
                <p className="mt-5 text-sm text-[var(--ink-soft)]">Three citizens are ahead of you.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-[var(--surface-muted)] px-6 py-20 sm:px-10 sm:py-28 lg:px-16">
        <div className="mx-auto grid max-w-[1180px] items-center gap-12 lg:grid-cols-2">
          <div className="grid min-h-[25rem] place-items-center rounded-2xl bg-[var(--pink)] p-6 sm:p-10">
            <div className="w-full max-w-sm rounded-2xl bg-[var(--surface-raised)] p-6 shadow-[var(--shadow)]">
              <div className="flex items-center justify-between"><p className="font-extrabold text-[var(--ink)]">Arrival plan</p><CheckCircle size={22} weight="fill" className="text-[var(--positive)]" /></div>
              <div className="mt-6 grid gap-4 text-sm">
                <div className="flex justify-between border-b border-[var(--line)] pb-3"><span className="text-[var(--ink-soft)]">Current place</span><strong className="text-[var(--ink)]">4</strong></div>
                <div className="flex justify-between border-b border-[var(--line)] pb-3"><span className="text-[var(--ink-soft)]">Travel time</span><strong className="text-[var(--ink)]">Plan from your location</strong></div>
                <div className="flex justify-between"><span className="text-[var(--ink-soft)]">Counter</span><strong className="text-[var(--ink)]">Assigned when called</strong></div>
              </div>
            </div>
          </div>
          <div className="lg:pl-10"><p className="eyebrow">Plan the visit</p><h2 className="mt-4 text-4xl font-medium tracking-[-0.05em] text-[var(--ink)] sm:text-6xl">Go when it makes sense.</h2><p className="mt-5 max-w-lg text-base leading-relaxed text-[var(--ink-soft)]">Use the live wait estimate to plan travel, keep documents ready, and reach the centre close to your turn.</p></div>
        </div>
      </section>

      <section className="bg-[var(--navy)] px-6 py-20 text-white sm:px-10 sm:py-28 lg:px-16">
        <div className="mx-auto max-w-[1180px]">
          <div className="max-w-3xl"><p className="text-sm font-bold text-[var(--accent)]">Built for public access</p><h2 className="mt-4 text-4xl font-medium tracking-[-0.05em] sm:text-6xl">Clear, private, and available to everyone.</h2><p className="mt-5 max-w-xl text-sm leading-relaxed text-slate-400">GATIMAAN uses authenticated passes, live service-centre updates, and accessible browser-based experiences.</p></div>
          <div className="mt-12 grid gap-px overflow-hidden rounded-2xl bg-white/10 md:grid-cols-3">
            {[[ShieldCheck, 'Protected account access'], [UsersThree, 'Designed for public centres'], [DeviceMobile, 'No app installation']].map(([Icon, label]) => { const TrustIcon = Icon as typeof ShieldCheck; return <div key={label as string} className="bg-[var(--navy)] p-6 sm:p-8"><TrustIcon size={26} weight="duotone" className="text-[var(--accent)]" /><p className="mt-10 font-extrabold">{label as string}</p></div>; })}
          </div>
        </div>
      </section>

      <section className="px-6 py-20 sm:px-10 sm:py-28 lg:px-16">
        <div className="mx-auto max-w-3xl">
          <h2 className="text-3xl font-medium tracking-[-0.04em] text-[var(--ink)] sm:text-5xl">Questions people ask</h2>
          <div className="mt-10 border-t border-[var(--line)]">
            {FAQS.map(([question, answer]) => <details key={question} className="group border-b border-[var(--line)] py-5"><summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-extrabold text-[var(--ink)]"><span>{question}</span><span className="text-xl font-normal text-[var(--ink-soft)] group-open:rotate-45">+</span></summary><p className="mt-3 max-w-xl text-sm leading-relaxed text-[var(--ink-soft)]">{answer}</p></details>)}
          </div>
        </div>
      </section>

      <section className="bg-[var(--accent)] px-6 py-20 text-[var(--accent-ink)] sm:px-10 lg:px-16">
        <div className="mx-auto flex max-w-[1180px] flex-col gap-7 lg:flex-row lg:items-end lg:justify-between">
          <div><p className="text-sm font-bold opacity-70">Ready when you are</p><h2 className="mt-3 max-w-[15ch] text-4xl font-medium tracking-[-0.05em] sm:text-6xl">Your place is seconds away.</h2></div>
          <Link to="/services" className="inline-flex min-h-12 w-fit items-center gap-2 rounded-xl bg-[var(--ink)] px-6 text-sm font-extrabold text-[var(--page)] transition hover:-translate-y-1 active:scale-[0.98]">Browse services <ArrowRight size={17} weight="bold" /></Link>
        </div>
      </section>
    </div>
  );
}
