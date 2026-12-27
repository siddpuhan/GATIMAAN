/**
 * Native Browser Web Speech Synthesis Voice Announcements for GATIMAAN.
 *
 * Provides clear, natural voice announcements for citizen queue events:
 * - "YOUR TURN" calling announcement with dynamic token, counter, and service.
 * - "SERVICE COMPLETED" closing announcement.
 *
 * Zero external TTS dependencies (uses native window.speechSynthesis).
 * Fully safe against browser autoplay policies and SSR contexts.
 */

export interface VoiceAnnouncementOptions {
  rate?: number;
  pitch?: number;
  volume?: number;
  lang?: string;
}

/**
 * Checks if the Web Speech API is supported in the current environment.
 */
export function isVoiceSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
}

/**
 * Cancels any ongoing or queued speech synthesis.
 */
export function cancelVoiceAnnouncement(): void {
  try {
    if (isVoiceSupported()) {
      window.speechSynthesis.cancel();
    }
  } catch (err) {
    console.debug('[VoiceAnnouncement] Cancel suppressed:', err);
  }
}

/**
 * Finds the best available clear English speech voice on the host system.
 */
function getPreferredVoice(): SpeechSynthesisVoice | null {
  if (!isVoiceSupported()) return null;

  try {
    const voices = window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) return null;

    // Prefer high-quality standard or English voices
    const preferred =
      voices.find((v) => v.lang.startsWith('en') && (v.name.includes('Natural') || v.name.includes('Google') || v.name.includes('Enhanced'))) ||
      voices.find((v) => v.lang.startsWith('en-IN')) ||
      voices.find((v) => v.lang.startsWith('en-US')) ||
      voices.find((v) => v.lang.startsWith('en-GB')) ||
      voices.find((v) => v.lang.startsWith('en')) ||
      voices[0];

    return preferred || null;
  } catch {
    return null;
  }
}

/**
 * Cleans text to prevent awkward pronunciation of technical symbols, UUIDs, or formatting.
 */
function sanitizeSpeechText(text: string): string {
  return text
    .replace(/[#_*\-\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Speaks the provided text using native browser speech synthesis.
 * Returns a promise resolving to true if spoken successfully, or false if unsupported/suppressed.
 */
export async function speak(
  text: string,
  options: VoiceAnnouncementOptions = {}
): Promise<boolean> {
  if (!isVoiceSupported() || !text.trim()) {
    return false;
  }

  return new Promise((resolve) => {
    try {
      // Cancel any overlapping background announcement
      window.speechSynthesis.cancel();

      const sanitized = sanitizeSpeechText(text);
      const UtteranceClass =
        (typeof window !== 'undefined' && window.SpeechSynthesisUtterance) ||
        (typeof globalThis !== 'undefined' && (globalThis as unknown as { SpeechSynthesisUtterance: typeof SpeechSynthesisUtterance }).SpeechSynthesisUtterance) ||
        (typeof SpeechSynthesisUtterance !== 'undefined' ? SpeechSynthesisUtterance : null);

      if (!UtteranceClass) {
        return resolve(false);
      }

      const utterance = new UtteranceClass(sanitized);

      utterance.rate = options.rate ?? 0.95;
      utterance.pitch = options.pitch ?? 1.0;
      utterance.volume = options.volume ?? 1.0;
      utterance.lang = options.lang ?? 'en-IN';

      const voice = getPreferredVoice();
      if (voice) {
        utterance.voice = voice;
      }

      utterance.onend = () => {
        resolve(true);
      };

      utterance.onerror = (event) => {
        // Non-fatal error (e.g. autoplay restriction, cancellation)
        console.debug('[VoiceAnnouncement] Speech synthesis event notice:', event.error);
        resolve(false);
      };

      window.speechSynthesis.speak(utterance);
    } catch (err) {
      console.debug('[VoiceAnnouncement] Speech playback suppressed by browser policy:', err);
      resolve(false);
    }
  });
}

/**
 * Constructs a natural, dynamic YOUR TURN announcement string.
 * Example: "Your token A024 has been called. Please proceed to Counter 3, Revenue and Land Records."
 */
export function buildYourTurnAnnouncement(
  ticketNumber: string,
  counterNameOrNumber: string,
  serviceName?: string
): string {
  const tokenFormatted = ticketNumber.split('').join(' '); // Speaks "A 0 2 4" clearly
  const counterClean = counterNameOrNumber.replace(/#/g, 'number ');
  const servicePart = serviceName ? `, ${serviceName}` : '';

  return `Your token ${tokenFormatted} has been called. Please proceed to ${counterClean}${servicePart}.`;
}

/**
 * Constructs a natural, dynamic SERVICE COMPLETED announcement string.
 * Example: "Your service has been completed. Thank you for using GATIMAAN."
 */
export function buildServiceCompletedAnnouncement(): string {
  return 'Your service has been completed. Thank you for using GATIMAAN.';
}
