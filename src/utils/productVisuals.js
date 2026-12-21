/**
 * Fathalla Market Kiosk — Unified Line Icons & High-Visibility Product Illustrations
 *
 * Follows `unslop` Pass 3 & Pass 8:
 *   1. UI Chrome uses a single 18px, 1.5-stroke line icon set inheriting currentColor (zero emojis in UI controls).
 *   2. Product Cards (especially Route View large cards & Best Sellers) render crisp, tactile,
 *      high-visibility vector merchandise illustrations keyed to each product's archetype & package color.
 */

const UI_ICON_PATHS = {
  search: `<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>`,
  close: `<path d="M18 6 6 18"/><path d="m6 6 12 12"/>`,
  cart: `<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2.5 3h2.6l2.2 11.2a2 2 0 0 0 2 1.6h8.8a2 2 0 0 0 1.9-1.5L21.5 7H6.2"/>`,
  route: `<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18h4a3.5 3.5 0 0 0 0-7h-1a3.5 3.5 0 0 1 0-7h4"/>`,
  moon: `<path d="M20.4 14.8A8.5 8.5 0 0 1 9.2 3.6a8.5 8.5 0 1 0 11.2 11.2Z"/>`,
  sun: `<circle cx="12" cy="12" r="4"/><path d="M12 2v2.2M12 19.8V22M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2 12h2.2M19.8 12H22M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/>`,
  mapPin: `<path d="M12 21s6.5-6.2 6.5-11.2a6.5 6.5 0 1 0-13 0C5.5 14.8 12 21 12 21Z"/><circle cx="12" cy="9.8" r="2.3"/>`,
  check: `<path d="M20 6 9 17l-5-5"/>`,
  plus: `<path d="M12 5v14M5 12h14"/>`,
  minus: `<path d="M5 12h14"/>`,
  layers: `<path d="m12 3 9 4.5-9 4.5-9-4.5L12 3Z"/><path d="m3 12 9 4.5 9-4.5"/><path d="m3 16.5 9 4.5 9-4.5"/>`,
  compass: `<circle cx="12" cy="12" r="9"/><polygon points="15.8 8.2 13.5 13.5 8.2 15.8 10.5 10.5 15.8 8.2"/>`,
  door: `<path d="M5 21h14"/><path d="M7 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16"/><circle cx="14" cy="12" r="0.8"/>`,
  stairs: `<path d="M4 19h4v-4h4v-4h4V7h4"/><path d="M4 11V6h5"/><path d="m4 6 5 5"/>`,
  cashier: `<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/><path d="M7 15h3"/>`,
  target: `<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2"/>`,
  camera: `<path d="M14.5 4h-5L7.5 6.5H4A2 2 0 0 0 2 8.5v9A2 2 0 0 0 4 19.5h16a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2h-3.5L14.5 4Z"/><circle cx="12" cy="12.5" r="3.5"/>`,
  download: `<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M4 19h16"/>`,
  printer: `<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>`,
  refresh: `<path d="M20 11A8 8 0 0 0 5.3 6.3L3 8.5"/><path d="M3 4v4.5h4.5"/><path d="M4 13a8 8 0 0 0 14.7 4.7L21 15.5"/><path d="M21 20v-4.5h-4.5"/>`,
  edit: `<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"/>`,
  arrowLeft: `<path d="M19 12H5"/><path d="m11 18-6-6 6-6"/>`,
  arrowUp: `<path d="M12 19V5"/><path d="m6 11 6-6 6 6"/>`,
  arrowDown: `<path d="M12 5v14"/><path d="m18 13-6 6-6-6"/>`,
  spark: `<polygon points="13 2 4 14 11 14 10 22 20 10 13 10 13 2"/>`,
  pause: `<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>`,
  play: `<polygon points="7 5 18 12 7 19 7 5"/>`,
  star: `<polygon points="12 3 14.8 8.7 21 9.6 16.5 14 17.6 20.2 12 17.3 6.4 20.2 7.5 14 3 9.6 9.2 8.7 12 3"/>`,
  tag: `<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3.4 13.4a2 2 0 0 1 0-2.8l7.2-7.2a2 2 0 0 1 1.4-.6H19a2 2 0 0 1 2 2v7a2 2 0 0 1-.4 1.4Z"/><circle cx="16.5" cy="7.5" r="1"/>`,
  trash: `<path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M10 11v6M14 11v6"/>`,
  flag: `<path d="M5 21V4"/><path d="M5 4h12l-2.5 4.5L17 13H5"/>`,
};

/**
 * Renders a crisp 18px (or custom size) 1.5-stroke SVG line icon inheriting currentColor.
 */
export function uiIcon(name, size = 18, extraClass = '') {
  const inner = UI_ICON_PATHS[name] || UI_ICON_PATHS.mapPin;
  const cls = extraClass ? ` class="ui-svg-icon ${extraClass}"` : ` class="ui-svg-icon"`;
  return `<svg${cls} width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}

/**
 * Renders a large, high-visibility vector product illustration SVG (`viewBox="0 0 80 80"`)
 * tailored to the product's physical archetype, SKU family, and real package color.
 */
export function renderProductVisualSVG(product, size = 76) {
  const main = product.packageColor || product.categoryColor || '#EA580C';
  const id = product.id || '';
  const mesh = product.meshType || 'box';

  let artwork = '';

  // Specific recognizable Egyptian hypermarket items & archetypes
  if (id === 'prod-01') {
    // Mango
    artwork = `
      <ellipse cx="40" cy="44" rx="19" ry="23" transform="rotate(-22 40 44)" fill="${main}"/>
      <ellipse cx="34" cy="37" rx="6" ry="12" transform="rotate(-22 34 37)" fill="#FDE68A" opacity="0.45"/>
      <path d="M40 20c2-6 8-9 14-7-2 6-8 9-14 7Z" fill="#15803D"/>
      <path d="M39 22v-6" stroke="#78350F" stroke-width="2.5" stroke-linecap="round"/>
    `;
  } else if (id === 'prod-02') {
    // Bananas
    artwork = `
      <path d="M20 52c10 10 32 6 40-14 2-5 1-11-2-14-3 10-18 24-38 28Z" fill="#FACC15" stroke="#CA8A04" stroke-width="2"/>
      <path d="M24 58c12 8 33 2 39-18 1-4 0-8-2-11-4 11-17 24-37 29Z" fill="#EAB308"/>
      <rect x="55" y="21" width="5" height="6" rx="1.5" fill="#713F12"/>
    `;
  } else if (mesh === 'fruit') {
    // Apples / Oranges
    artwork = `
      <circle cx="40" cy="45" r="21" fill="${main}"/>
      <circle cx="33" cy="38" r="6" fill="#FFFFFF" opacity="0.24"/>
      <path d="M40 24c2-6 8-9 13-7-2 6-7 9-13 7Z" fill="#15803D"/>
      <path d="M40 25v-6" stroke="#78350F" stroke-width="2.4" stroke-linecap="round"/>
    `;
  } else if (mesh === 'bread') {
    // Bakery loaf / croissant / flatbread
    artwork = `
      <rect x="15" y="34" width="50" height="26" rx="13" fill="${main}"/>
      <rect x="19" y="38" width="42" height="10" rx="5" fill="#FDE68A" opacity="0.38"/>
      <path d="M28 36l4 10M40 35l4 11M52 36l3 10" stroke="#FEF3C7" stroke-width="2.4" stroke-linecap="round"/>
    `;
  } else if (mesh === 'meat') {
    // Butcher tray with fresh cuts
    artwork = `
      <rect x="13" y="26" width="54" height="34" rx="8" fill="#E5E7EB" stroke="#9CA3AF" stroke-width="2"/>
      <rect x="18" y="31" width="44" height="24" rx="6" fill="${main}"/>
      <path d="M24 38c6-2 10 3 16 1s8-3 14 1M24 47c7 2 14-3 26 0" stroke="#FECACA" stroke-width="2.5" stroke-linecap="round"/>
    `;
  } else if (mesh === 'carton') {
    // Milk / Juice Gable-Top Carton
    artwork = `
      <polygon points="26,24 40,14 54,24" fill="${main}" opacity="0.82"/>
      <rect x="24" y="24" width="32" height="42" rx="4" fill="${main}"/>
      <rect x="28" y="34" width="24" height="18" rx="3" fill="#FFFFFF" opacity="0.92"/>
      <rect x="32" y="39" width="16" height="4" rx="2" fill="${main}"/>
      <rect x="35" y="46" width="10" height="3" rx="1.5" fill="#94A3B8"/>
      <circle cx="47" cy="20" r="3" fill="#FFFFFF"/>
    `;
  } else if (mesh === 'bottle') {
    // Liquid Bottle / Jug (Oil, Detergent, Water, Bleach)
    artwork = `
      <rect x="34" y="13" width="12" height="7" rx="2" fill="#475569"/>
      <path d="M31 20h18l6 11v31a5 5 0 0 1-5 5H30a5 5 0 0 1-5-5V31l6-11Z" fill="${main}"/>
      <rect x="29" y="36" width="22" height="18" rx="3" fill="#FFFFFF" opacity="0.9"/>
      <rect x="33" y="42" width="14" height="5" rx="2" fill="${main}"/>
    `;
  } else if (mesh === 'can') {
    // Canned Goods / Yogurt Tub
    artwork = `
      <ellipse cx="40" cy="24" rx="18" ry="5" fill="#94A3B8"/>
      <rect x="22" y="24" width="36" height="34" rx="4" fill="${main}"/>
      <rect x="25" y="34" width="30" height="15" rx="2.5" fill="#FFFFFF" opacity="0.9"/>
      <rect x="30" y="39" width="20" height="5" rx="2" fill="${main}"/>
      <ellipse cx="40" cy="58" rx="18" ry="4" fill="#64748B"/>
    `;
  } else if (mesh === 'bag') {
    // Rice / Pasta / Laundry Powder Bag / Tissue Pack
    artwork = `
      <path d="M21 20h38l-3 8 3 34H21l3-34-3-8Z" fill="${main}" stroke="${main}" stroke-width="2" stroke-linejoin="round"/>
      <rect x="21" y="18" width="38" height="5" rx="2" fill="#1F2937" opacity="0.22"/>
      <rect x="27" y="32" width="26" height="19" rx="4" fill="#FFFFFF" opacity="0.92"/>
      <circle cx="40" cy="41.5" r="5.5" fill="${main}"/>
    `;
  } else if (mesh === 'appliance') {
    // Home Appliance / Smart TV / Blender / Air Fryer
    if (id === 'prod-35') {
      // Smart TV
      artwork = `
        <rect x="14" y="20" width="52" height="34" rx="3" fill="#1E293B" stroke="${main}" stroke-width="2.5"/>
        <rect x="18" y="24" width="44" height="26" rx="1.5" fill="${main}" opacity="0.85"/>
        <path d="M32 60h16M40 54v6" stroke="#475569" stroke-width="3" stroke-linecap="round"/>
      `;
    } else {
      // Kitchen / Home Appliance
      artwork = `
        <rect x="24" y="18" width="32" height="26" rx="6" fill="#E2E8F0" stroke="#64748B" stroke-width="2"/>
        <rect x="22" y="42" width="36" height="22" rx="5" fill="${main}"/>
        <circle cx="40" cy="53" r="5" fill="#FFFFFF" opacity="0.9"/>
        <circle cx="40" cy="53" r="2.2" fill="#1E293B"/>
      `;
    }
  } else if (mesh === 'cookware') {
    // Cookware Pot / Pan
    artwork = `
      <path d="M14 36h52M18 36l3 22a5 5 0 0 0 5 4h28a5 5 0 0 0 5-4l3-22Z" fill="${main}"/>
      <ellipse cx="40" cy="34" rx="22" ry="5" fill="#334155"/>
      <rect x="35" y="26" width="10" height="4" rx="2" fill="#1E293B"/>
      <path d="M12 38h6M62 38h6" stroke="#1E293B" stroke-width="3.2" stroke-linecap="round"/>
    `;
  } else if (mesh === 'textile') {
    // Folded Cotton Towels / Apparel Stack
    artwork = `
      <rect x="18" y="46" width="44" height="13" rx="6" fill="${main}"/>
      <rect x="20" y="34" width="40" height="13" rx="6" fill="${main}" opacity="0.82"/>
      <rect x="22" y="22" width="36" height="13" rx="6" fill="${main}" opacity="0.64"/>
      <path d="M26 52h28M28 40h24" stroke="#FFFFFF" stroke-width="2" opacity="0.5" stroke-linecap="round"/>
    `;
  } else if (mesh === 'toy') {
    // Building Blocks / Toy Box
    artwork = `
      <rect x="24" y="20" width="12" height="7" rx="2" fill="${main}"/>
      <rect x="44" y="20" width="12" height="7" rx="2" fill="${main}"/>
      <rect x="18" y="26" width="44" height="34" rx="5" fill="${main}"/>
      <circle cx="31" cy="43" r="4.5" fill="#FDE047"/>
      <circle cx="49" cy="43" r="4.5" fill="#FFFFFF"/>
    `;
  } else {
    // Generic Boxed Grocery Package
    artwork = `
      <rect x="20" y="18" width="40" height="46" rx="5" fill="${main}"/>
      <rect x="25" y="28" width="30" height="18" rx="3" fill="#FFFFFF" opacity="0.92"/>
      <rect x="29" y="34" width="22" height="5" rx="2" fill="${main}"/>
      <rect x="29" y="51" width="14" height="4" rx="2" fill="#FFFFFF" opacity="0.55"/>
    `;
  }

  return `<svg class="prod-visual-svg" width="${size}" height="${size}" viewBox="0 0 80 80" fill="none" aria-hidden="true">${artwork}</svg>`;
}
