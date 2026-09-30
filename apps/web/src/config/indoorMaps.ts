/**
 * Indoor Wayfinding Map Configuration for GATIMAAN Citizen Portal.
 * Maps citizen services and counters to local offline-bundled floor plan assets.
 */

export interface IndoorMapStep {
  stepNumber: number;
  location: string;
  floor: 'Ground Floor' | 'First Floor';
  instruction: string;
  icon: string;
}

export interface IndoorMapConfig {
  id: string;
  serviceCodes: string[];
  counterNumbers: number[];
  counterKeywords: string[];
  nameKeywords: string[];
  destinationName: string;
  serviceCategory: string;
  floor: string;
  roomLocation: string;
  mapImageUrl: string;
  accentColor: 'rose' | 'sky' | 'emerald' | 'amber';
  legend: {
    start: string;
    destination: string;
    path: string;
  };
  steps: IndoorMapStep[];
}

export const INDOOR_MAPS_CONFIG: Record<string, IndoorMapConfig> = {
  REVENUE_LAND_RECORDS: {
    id: 'revenue-land-records',
    // Revenue, Tehsil, and Resident Certificate services handled at Revenue & Land Records counters
    serviceCodes: ['DOM', 'INC', 'CAST', 'EWS', 'LAND', 'REV'],
    counterNumbers: [2, 3],
    counterKeywords: ['revenue', 'land', 'certificate', 'tehsil', 'khasra', 'भू-अभिलेख', 'राजस्व'],
    nameKeywords: [
      'domicile',
      'resident',
      'income',
      'caste',
      'ews',
      'revenue',
      'land',
      'khasra',
      'b-1',
      'naksha',
      'bhu-abhilekh',
      'भू-अभिलेख',
      'राजस्व',
      'स्थानीय निवासी',
      'आय प्रमाण पत्र',
      'जाति प्रमाण पत्र',
    ],
    destinationName: 'Revenue & Land Records Counter',
    serviceCategory: 'Revenue / Land Records Department',
    floor: 'First Floor',
    roomLocation: 'First Floor • Top-Right Wing',
    mapImageUrl: '/maps/revenue-land-records-map.png',
    accentColor: 'rose',
    legend: {
      start: 'Main Gate (Ground Floor Entry)',
      destination: 'Revenue & Land Records Counter (1st Floor)',
      path: 'Ground Floor → Reception → Stairs → First Floor → Top-Right Counter',
    },
    steps: [
      {
        stepNumber: 1,
        location: 'Main Gate Entrance',
        floor: 'Ground Floor',
        instruction: 'Enter through the main civic center entrance at Ground Floor.',
        icon: '🟢',
      },
      {
        stepNumber: 2,
        location: 'Reception / Help Desk',
        floor: 'Ground Floor',
        instruction: 'Walk straight through the central lobby past Reception / Help Desk.',
        icon: 'ℹ️',
      },
      {
        stepNumber: 3,
        location: 'Stairs to First Floor',
        floor: 'Ground Floor',
        instruction: 'Proceed to the central staircase directly behind Reception and take the stairs to the First Floor.',
        icon: '🪜',
      },
      {
        stepNumber: 4,
        location: 'First Floor Corridor',
        floor: 'First Floor',
        instruction: 'Exit the stairs onto the First Floor landing and turn right into the main corridor.',
        icon: '➡️',
      },
      {
        stepNumber: 5,
        location: 'Revenue & Land Records Counter',
        floor: 'First Floor',
        instruction: 'Your destination is the dedicated Revenue & Land Records counter in the top-right corner.',
        icon: '🔴',
      },
    ],
  },
  AADHAAR_SERVICES: {
    id: 'aadhaar-services',
    serviceCodes: ['AAD', 'ADH'],
    counterNumbers: [5],
    counterKeywords: ['aadhaar', 'adhar', 'आधार'],
    nameKeywords: ['aadhaar', 'adhar', 'enrollment', 'biometric', 'आधार'],
    destinationName: 'Aadhaar Service Counter',
    serviceCategory: 'Aadhaar / Citizen Facilitation Services',
    floor: 'First Floor',
    roomLocation: 'First Floor • Top-Right Wing',
    mapImageUrl: '/maps/aadhaar-counter-map.png',
    accentColor: 'sky',
    legend: {
      start: 'Main Gate (Ground Floor Entry)',
      destination: 'Aadhaar Service Counter (1st Floor)',
      path: 'Ground Floor → Reception → Stairs → First Floor → Top-Right Room',
    },
    steps: [
      {
        stepNumber: 1,
        location: 'Main Gate Entrance',
        floor: 'Ground Floor',
        instruction: 'Enter through the main civic center entrance at Ground Floor.',
        icon: '🟢',
      },
      {
        stepNumber: 2,
        location: 'Reception / Help Desk',
        floor: 'Ground Floor',
        instruction: 'Walk straight through the central lobby past Reception / Help Desk.',
        icon: 'ℹ️',
      },
      {
        stepNumber: 3,
        location: 'Stairs to First Floor',
        floor: 'Ground Floor',
        instruction: 'Proceed to the central staircase directly behind Reception and take the stairs to the First Floor.',
        icon: '🪜',
      },
      {
        stepNumber: 4,
        location: 'First Floor Corridor',
        floor: 'First Floor',
        instruction: 'Exit the stairs onto the First Floor landing and turn right into the main corridor.',
        icon: '➡️',
      },
      {
        stepNumber: 5,
        location: 'Aadhaar Service Counter',
        floor: 'First Floor',
        instruction: 'Your destination is the dedicated Aadhaar Service Counter located in the top-right corner.',
        icon: '🔴',
      },
    ],
  },
};

/**
 * Resolves the indoor map configuration for a given service and/or assigned counter.
 * Supports explicit service codes (e.g. DOM, INC, LAND, AAD), counter numbers, and department keywords.
 * Returns null if no indoor map has been configured for the service/counter.
 */
export function getIndoorMapConfig(
  service?: { code?: string; name?: string; prefix?: string; description?: string | null } | null,
  counter?: { counterNumber?: number; name?: string } | null
): IndoorMapConfig | null {
  const codeUpper = (service?.code || service?.prefix || '').trim().toUpperCase();
  const nameLower = `${service?.name || ''} ${service?.description || ''}`.trim().toLowerCase();
  const counterNameLower = (counter?.name || '').trim().toLowerCase();
  const counterNum = counter?.counterNumber;

  for (const key of Object.keys(INDOOR_MAPS_CONFIG)) {
    const config = INDOOR_MAPS_CONFIG[key];

    // 1. Direct service code match (highest priority)
    if (codeUpper && config.serviceCodes.some((c) => c.toUpperCase() === codeUpper)) {
      return config;
    }

    // 2. Service name / description keyword match
    if (nameLower && config.nameKeywords.some((kw) => nameLower.includes(kw.toLowerCase()))) {
      return config;
    }

    // 3. Assigned counter number match
    if (counterNum !== undefined && config.counterNumbers.includes(counterNum)) {
      return config;
    }

    // 4. Assigned counter name keyword match
    if (counterNameLower && config.counterKeywords.some((kw) => counterNameLower.includes(kw.toLowerCase()))) {
      return config;
    }
  }

  return null;
}
