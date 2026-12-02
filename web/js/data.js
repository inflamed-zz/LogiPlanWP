// ============================================================================
// LogiPlanWP — Preset Fleet (with Door Openings, Wheel Arches & Axle Geometry),
// Reusable Cargo Templates & Error-Reporting LocalStorage Persistence
// ============================================================================

export const PALETTE_COLORS = [
  '#38BDF8', // Sky Cyan
  '#22C55E', // Signal Green
  '#F59E0B', // Cargo Amber
  '#EC4899', // Magenta
  '#A855F7', // Violet
  '#14B8A6', // Teal
  '#F97316', // Freight Orange
  '#6366F1'  // Indigo
];

export const DEFAULT_FLEET = [
  {
    id: 'preset_car_trailer',
    name: 'Car with Box Trailer',
    category: 'Car + Trailer',
    lengthCm: 300,
    widthCm: 150,
    heightCm: 180,
    doorHeightCm: 174,
    doorWidthCm: 146,
    maxPayloadKg: 650,
    hasAxles: true,
    frontAxleLabel: 'Tow Hitch',
    rearAxleLabel: 'Trailer Axle',
    frontAxlePosCm: -110, // Drawbar coupler ahead of front wall
    rearAxlePosCm: 165,   // Single axle slightly behind midpoint
    frontAxleMaxKg: 75,   // Max nose/tongue weight
    rearAxleMaxKg: 750,
    obstacles: [],
    isPreset: true
  },
  {
    id: 'preset_van',
    name: 'Delivery Van (Sprinter L2H2)',
    category: 'Van',
    lengthCm: 326,
    widthCm: 178,
    heightCm: 194,
    doorHeightCm: 184,
    doorWidthCm: 156,
    maxPayloadKg: 1150,
    hasAxles: true,
    frontAxleLabel: 'Front Axle',
    rearAxleLabel: 'Rear Axle',
    frontAxlePosCm: -130, // Cab front axle ahead of bulkhead
    rearAxlePosCm: 236,   // 366.5 cm wheelbase
    frontAxleMaxKg: 1650,
    rearAxleMaxKg: 2250,
    // Realistic rear wheel arches leaving 135 cm clear width between Z = 21.5 and Z = 156.5
    obstacles: [
      { id: 'wheel_arch_left', label: 'Left Wheel Arch', x: 165, y: 0, z: 0, lengthCm: 92, heightCm: 34, widthCm: 21.5 },
      { id: 'wheel_arch_right', label: 'Right Wheel Arch', x: 165, y: 0, z: 156.5, lengthCm: 92, heightCm: 34, widthCm: 21.5 }
    ],
    isPreset: true
  },
  {
    id: 'preset_20ft_container',
    name: '20-ft Shipping Container',
    category: 'Container',
    lengthCm: 589,
    widthCm: 235,
    heightCm: 239,
    doorHeightCm: 228,
    doorWidthCm: 234,
    maxPayloadKg: 28200,
    hasAxles: false,
    obstacles: [],
    isPreset: true
  },
  {
    id: 'preset_box_truck',
    name: 'Box Truck / Rigid Truck (7.5t)',
    category: 'Rigid Truck',
    lengthCm: 610,
    widthCm: 245,
    heightCm: 235,
    doorHeightCm: 230,
    doorWidthCm: 240,
    maxPayloadKg: 3200,
    hasAxles: true,
    frontAxleLabel: 'Front Axle',
    rearAxleLabel: 'Rear Axle',
    frontAxlePosCm: -45,
    rearAxlePosCm: 385, // ~430 cm wheelbase
    frontAxleMaxKg: 3200,
    rearAxleMaxKg: 5200,
    obstacles: [],
    isPreset: true
  },
  {
    id: 'preset_40ft_std',
    name: '40-ft Shipping Container',
    category: 'Container',
    lengthCm: 1203,
    widthCm: 235,
    heightCm: 239,
    doorHeightCm: 228,
    doorWidthCm: 234,
    maxPayloadKg: 26680,
    hasAxles: false,
    obstacles: [],
    isPreset: true
  },
  {
    id: 'preset_40ft_hc',
    name: '40-ft High Cube Container',
    category: 'Container',
    lengthCm: 1203,
    widthCm: 235,
    heightCm: 269,
    doorHeightCm: 258,
    doorWidthCm: 234,
    maxPayloadKg: 26500,
    hasAxles: false,
    obstacles: [],
    isPreset: true
  },
  {
    id: 'preset_std_trailer',
    name: 'Standard Semi-Trailer (13.6m)',
    category: 'Semi-Trailer',
    lengthCm: 1360,
    widthCm: 248,
    heightCm: 270,
    doorHeightCm: 265,
    doorWidthCm: 244,
    maxPayloadKg: 24000,
    hasAxles: true,
    frontAxleLabel: 'Kingpin',
    rearAxleLabel: 'Rear Tridem',
    frontAxlePosCm: 160,  // Standard EU kingpin 1.6m behind front wall
    rearAxlePosCm: 930,   // Standard EU tridem bogie center (~7.7m from kingpin)
    frontAxleMaxKg: 12000,
    rearAxleMaxKg: 24000,
    obstacles: [],
    isPreset: true
  },
  {
    id: 'preset_mega_trailer',
    name: 'Mega Trailer (3.0m Height)',
    category: 'Mega Trailer',
    lengthCm: 1360,
    widthCm: 248,
    heightCm: 300,
    doorHeightCm: 295,
    doorWidthCm: 244,
    maxPayloadKg: 24000,
    hasAxles: true,
    frontAxleLabel: 'Kingpin',
    rearAxleLabel: 'Rear Tridem',
    frontAxlePosCm: 160,
    rearAxlePosCm: 930,
    frontAxleMaxKg: 12000,
    rearAxleMaxKg: 24000,
    obstacles: [],
    isPreset: true
  }
];

/** Ensure any custom or legacy-stored vehicle object has valid door/axle/obstacle defaults. */
export function normalizeVehicle(v) {
  const preset = DEFAULT_FLEET.find((p) => p.id === v.id);
  const lengthCm = Math.max(100, Math.min(2500, Number(v.lengthCm) || 300));
  const widthCm = Math.max(80, Math.min(400, Number(v.widthCm) || 150));
  const heightCm = Math.max(80, Math.min(450, Number(v.heightCm) || 180));
  const maxPayloadKg = Math.max(200, Math.min(60000, Number(v.maxPayloadKg) || 1000));

  const doorHeightCm = Math.min(
    heightCm,
    Math.max(50, Number(v.doorHeightCm ?? preset?.doorHeightCm ?? heightCm))
  );
  const doorWidthCm = Math.min(
    widthCm,
    Math.max(50, Number(v.doorWidthCm ?? preset?.doorWidthCm ?? widthCm))
  );

  const isContainer = (v.category || '').toLowerCase().includes('container');
  const hasAxles = v.hasAxles !== undefined ? Boolean(v.hasAxles) : (preset?.hasAxles ?? !isContainer);

  return {
    ...preset,
    ...v,
    lengthCm,
    widthCm,
    heightCm,
    doorHeightCm,
    doorWidthCm,
    maxPayloadKg,
    hasAxles,
    frontAxleLabel: v.frontAxleLabel ?? preset?.frontAxleLabel ?? 'Front Axle',
    rearAxleLabel: v.rearAxleLabel ?? preset?.rearAxleLabel ?? 'Rear Axle',
    frontAxlePosCm: v.frontAxlePosCm ?? preset?.frontAxlePosCm ?? Math.round(lengthCm * 0.12),
    rearAxlePosCm: v.rearAxlePosCm ?? preset?.rearAxlePosCm ?? Math.round(lengthCm * 0.72),
    frontAxleMaxKg: v.frontAxleMaxKg ?? preset?.frontAxleMaxKg ?? Math.round(maxPayloadKg * 0.55),
    rearAxleMaxKg: v.rearAxleMaxKg ?? preset?.rearAxleMaxKg ?? Math.round(maxPayloadKg * 0.85),
    obstacles: Array.isArray(v.obstacles) ? v.obstacles : (preset?.obstacles ? structuredClone(preset.obstacles) : [])
  };
}

export const DEFAULT_TEMPLATES = [
  {
    id: 'tmpl_eu_auto',
    name: 'Standard EU Pallet - Auto Parts',
    notes: 'EUR 1 (120×80), double-stackable up to 900 kg',
    lengthCm: 120,
    widthCm: 80,
    heightCm: 125,
    weightKg: 450,
    defaultQuantity: 6,
    isStackable: true,
    isFragile: false,
    maxLoadOnTopKg: 900,
    colorHex: '#38BDF8'
  },
  {
    id: 'tmpl_iso_crate',
    name: 'Heavy Industrial Crate',
    notes: '120×100 ISO base, non-stackable machinery',
    lengthCm: 120,
    widthCm: 100,
    heightCm: 160,
    weightKg: 850,
    defaultQuantity: 4,
    isStackable: false,
    isFragile: false,
    maxLoadOnTopKg: 0,
    colorHex: '#F59E0B'
  },
  {
    id: 'tmpl_client_x',
    name: 'Client X Oversized Crate',
    notes: 'Long-frame export crate 200×100',
    lengthCm: 200,
    widthCm: 100,
    heightCm: 180,
    weightKg: 620,
    defaultQuantity: 2,
    isStackable: false,
    isFragile: false,
    maxLoadOnTopKg: 0,
    colorHex: '#EC4899'
  },
  {
    id: 'tmpl_fragile_elec',
    name: 'Fragile Electronics (Top-Only)',
    notes: 'Top tier only; never stack cargo above',
    lengthCm: 120,
    widthCm: 80,
    heightCm: 95,
    weightKg: 210,
    defaultQuantity: 4,
    isStackable: false,
    isFragile: true,
    maxLoadOnTopKg: 0,
    colorHex: '#A855F7'
  },
  {
    id: 'tmpl_ibc_tote',
    name: 'IBC Liquid Tote (1000L)',
    notes: 'Steel-caged tote, 1060 kg',
    lengthCm: 120,
    widthCm: 100,
    heightCm: 116,
    weightKg: 1060,
    defaultQuantity: 2,
    isStackable: true,
    isFragile: false,
    maxLoadOnTopKg: 1100,
    colorHex: '#22C55E'
  },
  {
    id: 'tmpl_half_pallet',
    name: 'Euro Half-Pallet (80×60)',
    notes: 'Retail display pallet, lightweight stackable',
    lengthCm: 80,
    widthCm: 60,
    heightCm: 110,
    weightKg: 180,
    defaultQuantity: 6,
    isStackable: true,
    isFragile: false,
    maxLoadOnTopKg: 400,
    colorHex: '#14B8A6'
  }
];

export const DEFAULT_CARGO_ITEMS = [
  {
    id: 'cargo_demo_1',
    templateId: 'tmpl_eu_auto',
    name: 'Standard EU Pallet - Auto Parts',
    lengthCm: 120,
    widthCm: 80,
    heightCm: 125,
    weightKg: 450,
    quantity: 10,
    isStackable: true,
    isFragile: false,
    maxLoadOnTopKg: 900,
    colorHex: '#38BDF8'
  },
  {
    id: 'cargo_demo_2',
    templateId: 'tmpl_iso_crate',
    name: 'Heavy Industrial Crate',
    lengthCm: 120,
    widthCm: 100,
    heightCm: 160,
    weightKg: 850,
    quantity: 6,
    isStackable: false,
    isFragile: false,
    maxLoadOnTopKg: 0,
    colorHex: '#F59E0B'
  },
  {
    id: 'cargo_demo_3',
    templateId: 'tmpl_client_x',
    name: 'Client X Oversized Crate',
    lengthCm: 200,
    widthCm: 100,
    heightCm: 180,
    weightKg: 620,
    quantity: 3,
    isStackable: false,
    isFragile: false,
    maxLoadOnTopKg: 0,
    colorHex: '#EC4899'
  },
  {
    id: 'cargo_demo_4',
    templateId: 'tmpl_fragile_elec',
    name: 'Fragile Electronics (Top-Only)',
    lengthCm: 120,
    widthCm: 80,
    heightCm: 95,
    weightKg: 210,
    quantity: 4,
    isStackable: false,
    isFragile: true,
    maxLoadOnTopKg: 0,
    colorHex: '#A855F7'
  }
];

const STORAGE_KEYS = {
  fleet: 'logiplanwp_fleet_v2',
  templates: 'logiplanwp_templates_v2',
  orders: 'logiplanwp_orders_v2'
};

let storageErrorHandler = null;

export function setStorageErrorHandler(fn) {
  storageErrorHandler = fn;
}

function safeReadJson(key) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return { exists: false, value: null };
    return { exists: true, value: JSON.parse(raw) };
  } catch (err) {
    storageErrorHandler?.(`Could not read saved data (${key}): ${err.message || err}`);
    return { exists: false, value: null };
  }
}

function safeWriteJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return { ok: true };
  } catch (err) {
    const msg =
      err?.name === 'QuotaExceededError'
        ? 'Browser storage is full — delete old bookings to save new data.'
        : `Failed to save to browser storage: ${err?.message || 'Storage unavailable'}`;
    storageErrorHandler?.(msg);
    return { ok: false, error: msg };
  }
}

export const Storage = {
  loadFleet() {
    const res = safeReadJson(STORAGE_KEYS.fleet);
    if (res.exists && Array.isArray(res.value) && res.value.length > 0) {
      // Refresh preset geometry while keeping custom vehicles intact
      return res.value.map((v) => {
        if (v.isPreset) {
          const fresh = DEFAULT_FLEET.find((p) => p.id === v.id);
          return fresh ? structuredClone(fresh) : normalizeVehicle(v);
        }
        return normalizeVehicle(v);
      });
    }
    return structuredClone(DEFAULT_FLEET);
  },
  saveFleet(fleet) {
    return safeWriteJson(STORAGE_KEYS.fleet, fleet);
  },
  loadTemplates() {
    const res = safeReadJson(STORAGE_KEYS.templates);
    // Respect intentionally emptied array [] — only seed defaults when key has never been stored!
    if (res.exists && Array.isArray(res.value)) {
      return res.value;
    }
    return structuredClone(DEFAULT_TEMPLATES);
  },
  saveTemplates(templates) {
    return safeWriteJson(STORAGE_KEYS.templates, templates);
  },
  loadOrders() {
    const res = safeReadJson(STORAGE_KEYS.orders);
    if (res.exists && Array.isArray(res.value)) {
      return res.value;
    }
    return [];
  },
  saveOrders(orders) {
    return safeWriteJson(STORAGE_KEYS.orders, orders);
  }
};
