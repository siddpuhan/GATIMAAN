/**
 * Web Audio API & Vibration Alerts for GATIMAAN Phase 13.
 *
 * Provides instant, zero-asset audio synthesis and safe tactile vibration
 * without requiring external MP3 files or breaking on strict browser policies.
 */

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

/**
 * Plays a pleasant civic turn chime: ascending C5 -> E5 -> G5 -> C6 harmonic sequence.
 * Fails safely if browser policy blocks autoplay before user interaction.
 */
export async function playYourTurnSound(): Promise<void> {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {
        // Autoplay blocked by browser policy prior to user gesture
      });
    }

    if (ctx.state !== 'running') {
      return;
    }

    const now = ctx.currentTime;
    const notes = [
      { freq: 523.25, time: 0.0, dur: 0.18 }, // C5
      { freq: 659.25, time: 0.12, dur: 0.18 }, // E5
      { freq: 783.99, time: 0.24, dur: 0.22 }, // G5
      { freq: 1046.5, time: 0.36, dur: 0.45 }, // C6
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, now + note.time);

      gain.gain.setValueAtTime(0, now + note.time);
      gain.gain.linearRampToValueAtTime(0.28, now + note.time + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.time + note.dur);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + note.time);
      osc.stop(now + note.time + note.dur + 0.05);
    }
  } catch (err) {
    // Graceful fallback - do not interrupt application flow
    console.debug('[GATIMAAN Audio] Turn chime suppressed by browser policy:', err);
  }
}

/**
 * Triggers safe device vibration where supported by the browser and hardware.
 */
export function triggerYourTurnVibration(): void {
  try {
    if (typeof window !== 'undefined' && 'navigator' in window && 'vibrate' in navigator) {
      // Pattern: buzz, pause, buzz, pause, long buzz
      navigator.vibrate([250, 100, 250, 100, 400]);
    }
  } catch (err) {
    console.debug('[GATIMAAN Vibration] Vibration API not available or suppressed:', err);
  }
}
