// ============================================================================
// LogiPlanWP — Preset Fleet, Reusable Cargo Templates & LocalStorage Persistence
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
    maxPayloadKg: 1200,
    isPreset: true
  },
  {
    id: 'preset_van',
    name: 'Delivery Van (Sprinter L2H2)',
    category: 'Van',
    lengthCm: 326,
    widthCm: 178,
    heightCm: 194,
    maxPayloadKg: 1150,
    isPreset: true
  },
  {
    id: 'preset_20ft_container',
    name: '20-ft Shipping Container',
    category: 'Container',
    lengthCm: 589,
    widthCm: 235,
    heightCm: 239,
    maxPayloadKg: 28200,
    isPreset: true
  },
  {
    id: 'preset_box_truck',
    name: 'Box Truck / Rigid Truck (7.5t)',
    category: 'Rigid Truck',
    lengthCm: 610,
    widthCm: 245,
    heightCm: 235,
    maxPayloadKg: 3200,
    isPreset: true
  },
  {
    id: 'preset_40ft_std',
    name: '40-ft Shipping Container',
    category: 'Container',
    lengthCm: 1203,
    widthCm: 235,
    heightCm: 239,
    maxPayloadKg: 26680,
    isPreset: true
  },
  {
    id: 'preset_40ft_hc',
    name: '40-ft High Cube Container',
    category: 'Container',
    lengthCm: 1203,
    widthCm: 235,
    heightCm: 269,
    maxPayloadKg: 26500,
    isPreset: true
  },
  {
    id: 'preset_std_trailer',
    name: 'Standard Semi-Trailer (13.6m)',
    category: 'Semi-Trailer',
    lengthCm: 1360,
    widthCm: 248,
    heightCm: 270,
    maxPayloadKg: 24000,
    isPreset: true
  },
  {
    id: 'preset_mega_trailer',
    name: 'Mega Trailer (3.0m Height)',
    category: 'Mega Trailer',
    lengthCm: 1360,
    widthCm: 248,
    heightCm: 300,
    maxPayloadKg: 24000,
    isPreset: true
  }
];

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
  fleet: 'logiplanwp_fleet_v1',
  templates: 'logiplanwp_templates_v1',
  orders: 'logiplanwp_orders_v1'
};

export const Storage = {
  loadFleet() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.fleet) || 'null');
      if (Array.isArray(saved) && saved.length > 0) return saved;
    } catch (_) {}
    return structuredClone(DEFAULT_FLEET);
  },
  saveFleet(fleet) {
    try { localStorage.setItem(STORAGE_KEYS.fleet, JSON.stringify(fleet)); } catch (_) {}
  },
  loadTemplates() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.templates) || 'null');
      if (Array.isArray(saved) && saved.length > 0) return saved;
    } catch (_) {}
    return structuredClone(DEFAULT_TEMPLATES);
  },
  saveTemplates(templates) {
    try { localStorage.setItem(STORAGE_KEYS.templates, JSON.stringify(templates)); } catch (_) {}
  },
  loadOrders() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.orders) || 'null');
      if (Array.isArray(saved)) return saved;
    } catch (_) {}
    return [];
  },
  saveOrders(orders) {
    try { localStorage.setItem(STORAGE_KEYS.orders, JSON.stringify(orders)); } catch (_) {}
  }
};
