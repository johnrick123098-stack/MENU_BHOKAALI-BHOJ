import { calculateSubtotal, calculateCartTotals } from './calculateCartTotal';
import { RESTAURANT_MAPS_LINK } from './distanceUtils';

/**
 * Formats a single combined address string for display/fallback.
 * @param {Object} customer
 * @returns {string}
 */
export function formatCustomerAddressString(customer) {
  if (!customer) return '';
  
  // If structured fields exist
  const parts = [];
  if (customer.buildingName) parts.push(customer.buildingName);
  if (customer.area) parts.push(customer.area);
  if (customer.landmark) parts.push(`Near ${customer.landmark}`);
  if (customer.pincode) parts.push(`Pincode: ${customer.pincode}`);

  if (parts.length > 0) {
    return parts.join(', ');
  }

  return customer.address || '';
}

/**
 * Generates the WhatsApp order message formatted cleanly with structured customer details.
 *
 * @param {Array}  cart     - Array of cart items
 * @param {Object} customer - Customer details
 * @returns {string} Unencoded formatted text string
 */
export function createWhatsAppMessage(cart, customer) {
  const distanceCharge = customer.distanceCharge || 0;
  const { subtotal, deliveryFee, totalAmount, isFreeDelivery } = calculateCartTotals(cart, distanceCharge);

  // ── Items list ────────────────────────────────────────────────────────────
  const itemsList = cart
    .map((item) => {
      const itemSubtotal = calculateSubtotal(item);
      const variantSuffix =
        item.variantLabel && item.variantLabel !== 'Standard'
          ? ` (${item.variantLabel})`
          : '';
      return `${item.quantity} × ${item.name}${variantSuffix} — ₹${itemSubtotal}`;
    })
    .join('\n');

  // ── Totals block ──────────────────────────────────────────────────────────
  let totalsBlock = `Subtotal: ₹${subtotal}`;
  if (!isFreeDelivery && deliveryFee > 0) {
    totalsBlock += `\nDelivery Charge: ₹${deliveryFee}`;
  } else {
    totalsBlock += `\nDelivery: FREE`;
  }
  if (distanceCharge > 0) {
    totalsBlock += `\nDistance Charge: ₹${distanceCharge}`;
  }
  totalsBlock += `\n*Total: ₹${totalAmount}*`;

  // ── Address block ─────────────────────────────────────────────────────────
  let addressLines = [];
  if (customer.buildingName || customer.area) {
    if (customer.buildingName) addressLines.push(`Building/Apt: ${customer.buildingName}`);
    if (customer.area) addressLines.push(`Area/Locality: ${customer.area}`);
    if (customer.landmark) addressLines.push(`Landmark: ${customer.landmark}`);
    if (customer.pincode) addressLines.push(`Pincode: ${customer.pincode}`);
  } else if (customer.address) {
    addressLines.push(customer.address);
    if (customer.pincode) addressLines.push(`Pincode: ${customer.pincode}`);
  }

  const addressText = addressLines.join('\n');

  // ── Location line (Google Maps link when GPS was used) ────────────────────
  let locationLine = '';
  if (customer.locationMode === 'gps' && customer.mapsLink) {
    const distKm = customer.distanceKm ? ` (${customer.distanceKm.toFixed(1)} km from restaurant)` : '';
    locationLine = `\n📍 My Location${distKm}: ${customer.mapsLink}`;
  }

  // ── Restaurant direction note ─────────────────────────────────────────────
  const restaurantNote = `\n\n📌 Restaurant Location: ${RESTAURANT_MAPS_LINK}`;

  // ── Full message ──────────────────────────────────────────────────────────
  let message = `🍽️ *New Order — Bhokaali Bhoj*\n\n*Items Ordered:*\n${itemsList}\n\n*Billing:*\n${totalsBlock}\n\n*Customer Details:*\nName: ${customer.fullName || customer.name || ''}\nPhone: ${customer.phoneNumber || customer.phone || ''}\n\n*Delivery Address:*\n${addressText}${locationLine}`;

  const instructions = customer.specialInstructions || customer.instructions;
  if (instructions && instructions.trim() !== '') {
    message += `\n\n💬 Special Instructions: ${instructions.trim()}`;
  }

  message += restaurantNote;

  return message;
}

/**
 * Builds the full WhatsApp URL with encoded message.
 * Destination phone: 918130715553
 */
export function buildWhatsAppUrl(cart, customer) {
  const message = createWhatsAppMessage(cart, customer);
  const phoneNumber = '918130715553';
  return `https://wa.me/${phoneNumber}?text=${encodeURIComponent(message)}`;
}
