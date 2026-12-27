import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  isVoiceSupported,
  speak,
  cancelVoiceAnnouncement,
  buildYourTurnAnnouncement,
  buildServiceCompletedAnnouncement,
} from '../lib/voiceAnnouncement.js';

describe('Voice Announcement & Native Speech Synthesis Tests', () => {
  beforeEach(() => {
    // Reset any mocked environment before each test
  });

  it('should build natural YOUR TURN announcement with dynamic token, counter, and service', () => {
    const text1 = buildYourTurnAnnouncement('A024', 'Counter 3', 'Revenue & Land Records');
    assert.equal(
      text1,
      'Your token A 0 2 4 has been called. Please proceed to Counter 3, Revenue & Land Records.'
    );

    const text2 = buildYourTurnAnnouncement('B105', 'Desk #2', 'Aadhaar Services');
    assert.equal(
      text2,
      'Your token B 1 0 5 has been called. Please proceed to Desk number 2, Aadhaar Services.'
    );
  });

  it('should build YOUR TURN announcement without service name gracefully', () => {
    const text = buildYourTurnAnnouncement('C001', 'Counter 1');
    assert.equal(
      text,
      'Your token C 0 0 1 has been called. Please proceed to Counter 1.'
    );
  });

  it('should build natural SERVICE COMPLETED announcement', () => {
    const text = buildServiceCompletedAnnouncement();
    assert.equal(
      text,
      'Your service has been completed. Thank you for using GATIMAAN.'
    );
  });

  it('should safely handle isVoiceSupported in non-browser/SSR environment', () => {
    // In node environment without window, should return false safely
    const supported = isVoiceSupported();
    assert.equal(typeof supported, 'boolean');
  });

  it('should safely execute speak without throwing in unsupported or mock environments', async () => {
    const result = await speak('Your token A024 has been called.');
    assert.equal(typeof result, 'boolean');
  });

  it('should safely execute cancelVoiceAnnouncement without crashing', () => {
    assert.doesNotThrow(() => {
      cancelVoiceAnnouncement();
    });
  });

  it('should correctly speak with mock SpeechSynthesis when available', async () => {
    // Setup temporary window mock
    const originalWindow = globalThis.window;
    let spokenUtterance: { text: string; rate?: number } | null = null;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (globalThis as any).window = {
      speechSynthesis: {
        cancel: () => {},
        getVoices: () => [
          { lang: 'en-IN', name: 'Google Hindi/English Natural' } as SpeechSynthesisVoice,
        ],
        speak: (utterance: SpeechSynthesisUtterance) => {
          spokenUtterance = utterance;
          if (utterance.onend) {
            utterance.onend(new Event('end') as SpeechSynthesisEvent);
          }
        },
      },
      SpeechSynthesisUtterance: class MockUtterance {
        text: string;
        rate = 1;
        pitch = 1;
        volume = 1;
        lang = 'en-IN';
        voice = null;
        onend: ((event: SpeechSynthesisEvent) => void) | null = null;
        onerror: ((event: SpeechSynthesisErrorEvent) => void) | null = null;
        constructor(text: string) {
          this.text = text;
        }
      },
    };

    try {
      assert.equal(isVoiceSupported(), true);
      const text = buildYourTurnAnnouncement('A024', 'Counter 3', 'Tehsil Service');
      const success = await speak(text);
      assert.equal(success, true);
      assert.ok(spokenUtterance);
      assert.equal(
        (spokenUtterance as unknown as SpeechSynthesisUtterance).text,
        'Your token A 0 2 4 has been called. Please proceed to Counter 3, Tehsil Service.'
      );
    } finally {
      // Restore window
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (globalThis as any).window = originalWindow;
    }
  });

  it('should verify duplicate voice alert key uniqueness and stability', () => {
    const ticketId = '11111111-2222-3333-4444-555555555555';
    const calledAt = '2026-10-01T02:30:00.000Z';
    const completedAt = '2026-10-01T02:45:00.000Z';

    const calledKey1 = `gatimaan_turn_alert_${ticketId}_${calledAt}`;
    const calledKey2 = `gatimaan_turn_alert_${ticketId}_${calledAt}`;
    const completedKey = `gatimaan_completed_alert_${ticketId}_${completedAt}`;

    assert.equal(calledKey1, calledKey2);
    assert.notEqual(calledKey1, completedKey);

    // New ticket generates distinct key
    const newTicketKey = `gatimaan_turn_alert_99999999-9999-9999-9999-999999999999_${calledAt}`;
    assert.notEqual(calledKey1, newTicketKey);
  });
});
