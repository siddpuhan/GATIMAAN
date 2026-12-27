import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { en } from '../i18n/en.js';
import { hi } from '../i18n/hi.js';
import { ServiceDTO } from '@gatimaan/shared';

describe('Bilingual English/Hindi i18n Dictionary & Resolution Tests', () => {
  it('should have complete top-level key parity between English and Hindi dictionaries', () => {
    const enSections = Object.keys(en) as (keyof typeof en)[];
    const hiSections = Object.keys(hi) as (keyof typeof hi)[];

    assert.deepEqual(
      enSections.sort(),
      hiSections.sort(),
      'Top-level translation sections must match'
    );

    // Verify common keys
    assert.deepEqual(
      Object.keys(en.common).sort(),
      Object.keys(hi.common).sort(),
      'common section keys must match'
    );

    // Verify home keys
    assert.deepEqual(
      Object.keys(en.home).sort(),
      Object.keys(hi.home).sort(),
      'home section keys must match'
    );

    // Verify services keys
    assert.deepEqual(
      Object.keys(en.services).sort(),
      Object.keys(hi.services).sort(),
      'services section keys must match'
    );

    // Verify footer keys
    assert.deepEqual(
      Object.keys(en.footer).sort(),
      Object.keys(hi.footer).sort(),
      'footer section keys must match'
    );
  });

  it('should have all 12 core citizen services mapped in both English and Hindi catalogs', () => {
    const requiredCodes = [
      'DOM',
      'INC',
      'CAST',
      'EWS',
      'LAND',
      'REV',
      'BTH',
      'DTH',
      'SAM',
      'AAD',
      'ADH',
      'ELEC',
    ];

    for (const code of requiredCodes) {
      assert.ok(en.serviceCatalog[code], `English serviceCatalog must contain ${code}`);
      assert.ok(hi.serviceCatalog[code], `Hindi serviceCatalog must contain ${code}`);
      assert.ok(
        hi.serviceCatalog[code].name.length > 0,
        `Hindi serviceCatalog for ${code} must have a non-empty name`
      );
      assert.ok(
        hi.serviceCatalog[code].description.length > 0,
        `Hindi serviceCatalog for ${code} must have a non-empty description`
      );
    }
  });

  it('should return authentic Hindi Devanagari titles for key public services', () => {
    assert.equal(hi.serviceCatalog['DOM'].name, 'मूल / स्थानीय निवासी प्रमाण पत्र');
    assert.equal(hi.serviceCatalog['INC'].name, 'आय प्रमाण पत्र');
    assert.equal(hi.serviceCatalog['CAST'].name, 'जाति प्रमाण पत्र (SC / ST / OBC)');
    assert.equal(hi.serviceCatalog['EWS'].name, 'आर्थिक रूप से कमजोर वर्ग (EWS) प्रमाण पत्र');
    assert.equal(hi.serviceCatalog['LAND'].name, 'भू-अभिलेख — खसरा / बी-1 / नक्शा');
    assert.equal(hi.serviceCatalog['BTH'].name, 'जन्म पंजीकरण एवं प्रमाण पत्र');
    assert.equal(hi.serviceCatalog['DTH'].name, 'मृत्यु पंजीकरण एवं प्रमाण पत्र');
    assert.equal(hi.serviceCatalog['SAM'].name, 'समग्र सामाजिक सुरक्षा ID / ई-KYC');
    assert.equal(hi.serviceCatalog['AAD'].name, 'आधार नामांकन एवं अद्यतन सहायता');
    assert.equal(hi.serviceCatalog['ELEC'].name, 'विद्युत एवं उपयोगिता बिल भुगतान');
  });

  it('should correctly interpolate parameter tokens in translation strings', () => {
    function interpolate(template: string, params?: Record<string, string | number>): string {
      if (!params) return template;
      return Object.entries(params).reduce(
        (acc, [key, val]) => acc.replace(new RegExp(`\\{${key}\\}`, 'g'), String(val)),
        template
      );
    }

    const enWaiting = interpolate(en.services.waitingCount, { count: 5 });
    assert.equal(enWaiting, '5 waiting');

    const hiWaiting = interpolate(hi.services.waitingCount, { count: 5 });
    assert.equal(hiWaiting, '5 प्रतीक्षारत');

    const enTokenBanner = interpolate(en.services.activeTokenBannerDesc, {
      token: 'DOM-104',
      service: 'Domicile Certificate',
    });
    assert.equal(
      enTokenBanner,
      'You are currently holding token DOM-104 for Domicile Certificate. Track your live queue position and estimated wait time directly.'
    );

    const hiTokenBanner = interpolate(hi.services.activeTokenBannerDesc, {
      token: 'DOM-104',
      service: 'मूल निवासी प्रमाण पत्र',
    });
    assert.equal(
      hiTokenBanner,
      'वर्तमान में आपके पास मूल निवासी प्रमाण पत्र के लिए टोकन DOM-104 सक्रिय है। अपनी लाइव कतार स्थिति और अनुमानित समय देखें।'
    );
  });

  it('should gracefully fallback to service.name when a custom or unmapped service code is provided', () => {
    const customService: ServiceDTO = {
      id: 'srv-custom-99',
      name: 'Custom Revenue Grant Desk',
      code: 'CRG99',
      prefix: 'CRG',
      description: 'Special administrative desk',
      avgDurationMinutes: 10,
      priority: 1,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    // Simulated resolution function
    function resolveName(service: ServiceDTO, lang: 'en' | 'hi'): string {
      if (lang === 'hi') {
        return hi.serviceCatalog[service.code]?.name || service.name;
      }
      return en.serviceCatalog[service.code]?.name || service.name;
    }

    assert.equal(
      resolveName(customService, 'hi'),
      'Custom Revenue Grant Desk',
      'Should safely fall back to original service.name'
    );
    assert.equal(
      resolveName(customService, 'en'),
      'Custom Revenue Grant Desk',
      'Should safely fall back to original service.name in English'
    );
  });

  it('should verify editorial footer translation keys and authentic bilingual copy', () => {
    assert.equal(en.footer.stayConnected, 'Stay Connected with GATIMAAN');
    assert.equal(hi.footer.stayConnected, 'गतिमान से जुड़े रहें');

    assert.equal(en.footer.colServices, 'Services');
    assert.equal(hi.footer.colServices, 'सेवाएँ');

    assert.equal(en.footer.colExplore, 'Explore');
    assert.equal(hi.footer.colExplore, 'एक्सप्लोर करें');

    assert.equal(en.footer.colSupport, 'Support');
    assert.equal(hi.footer.colSupport, 'सहायता');
  });
});
