import React, { useState } from 'react';
import { ArrowLeft, MessageCircle, Copy, Check, ExternalLink } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { calculateSubtotal } from '../utils/calculateCartTotal';
import { buildWhatsAppUrl, createWhatsAppMessage } from '../utils/createWhatsAppMessage';

export default function OrderReview({ onBack, onWhatsAppOrderSent }) {
  const { cart, customer, subtotal, deliveryFee, distanceCharge, totalAmount, isFreeDelivery } = useCart();
  const [copied, setCopied] = useState(false);
  const [popupBlocked, setPopupBlocked] = useState(false);

  const whatsappUrl = buildWhatsAppUrl(cart, customer);
  const rawMessage = createWhatsAppMessage(cart, customer);

  const handleOrderWhatsApp = () => {
    try {
      const win = window.open(whatsappUrl, '_blank');
      if (!win || win.closed || typeof win.closed === 'undefined') {
        // Fallback if popup blocked
        setPopupBlocked(true);
      } else {
        onWhatsAppOrderSent();
      }
    } catch (err) {
      console.error('Failed to open WhatsApp window', err);
      setPopupBlocked(true);
    }
  };

  const handleCopyMessage = () => {
    navigator.clipboard.writeText(rawMessage);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="space-y-4 text-stone-900">
      
      {/* Header Banner */}
      <div className="bg-stone-900 text-white rounded-xl p-3.5 flex items-center justify-between">
        <div>
          <h3 className="font-bold font-serif text-base text-amber-300">
            Review Your Order
          </h3>
          <p className="text-xs text-stone-300">
            Please confirm your items & delivery address
          </p>
        </div>
        <div className="text-right">
          <span className="text-[10px] uppercase font-bold text-stone-400 block">Total</span>
          <span className="text-lg font-extrabold text-amber-300">₹{totalAmount}</span>
        </div>
      </div>

      {/* Items Summary Table */}
      <div className="bg-stone-50 border border-stone-200 rounded-xl p-3.5 space-y-2.5">
        <h4 className="text-xs font-bold text-stone-500 uppercase tracking-wider border-b border-stone-200 pb-1.5">
          Order Items ({cart.length})
        </h4>

        <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
          {cart.map((item) => {
            const subtotal = calculateSubtotal(item);
            return (
              <div key={item.cartId} className="flex items-center justify-between text-xs sm:text-sm py-1 border-b border-stone-100 last:border-0">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-orange-700 bg-orange-100 px-1.5 py-0.5 rounded text-[11px]">
                    {item.quantity}×
                  </span>
                  <span className="font-medium text-stone-800">
                    {item.name}
                    {item.variantLabel && item.variantLabel !== 'Standard' && (
                      <span className="text-stone-500 text-[11px] ml-1">
                        ({item.variantLabel})
                      </span>
                    )}
                  </span>
                </div>
                <span className="font-bold text-stone-900">₹{subtotal}</span>
              </div>
            );
          })}
        </div>

        <div className="pt-2 border-t border-stone-200 space-y-1.5 text-xs">
          <div className="flex items-center justify-between text-stone-600">
            <span>Items Subtotal</span>
            <span className="font-semibold">₹{subtotal}</span>
          </div>
          <div className="flex items-center justify-between text-stone-600">
            <span>Home Delivery</span>
            {isFreeDelivery ? (
              <span className="font-semibold text-emerald-700">FREE</span>
            ) : (
              <span className="font-semibold text-orange-700">+₹{deliveryFee}</span>
            )}
          </div>
          {distanceCharge > 0 && (
            <div className="flex items-center justify-between text-stone-600">
              <span>Distance Surcharge (2-5km)</span>
              <span className="font-semibold text-orange-700">+₹{distanceCharge}</span>
            </div>
          )}
          <div className="flex items-center justify-between text-sm sm:text-base font-extrabold text-stone-900 border-t border-stone-200 pt-1.5">
            <span>Grand Total</span>
            <span className="text-orange-700">₹{totalAmount}</span>
          </div>
        </div>
      </div>

      {/* Customer Info Box */}
      <div className="bg-stone-50 border border-stone-200 rounded-xl p-3.5 space-y-2 text-xs">
        <h4 className="font-bold text-stone-500 uppercase tracking-wider border-b border-stone-200 pb-1.5">
          Customer & Delivery Info
        </h4>

        <div className="grid grid-cols-3 gap-1">
          <span className="text-stone-500 font-semibold">Name:</span>
          <span className="col-span-2 font-bold text-stone-900">{customer.fullName || customer.name}</span>
        </div>

        <div className="grid grid-cols-3 gap-1">
          <span className="text-stone-500 font-semibold">Phone:</span>
          <span className="col-span-2 font-bold text-stone-900">{customer.phoneNumber || customer.phone}</span>
        </div>

        {customer.buildingName && (
          <div className="grid grid-cols-3 gap-1">
            <span className="text-stone-500 font-semibold">Building:</span>
            <span className="col-span-2 font-medium text-stone-800">{customer.buildingName}</span>
          </div>
        )}

        {customer.area && (
          <div className="grid grid-cols-3 gap-1">
            <span className="text-stone-500 font-semibold">Area / Locality:</span>
            <span className="col-span-2 font-medium text-stone-800">{customer.area}</span>
          </div>
        )}

        {customer.landmark && (
          <div className="grid grid-cols-3 gap-1">
            <span className="text-stone-500 font-semibold">Landmark:</span>
            <span className="col-span-2 font-medium text-stone-800">{customer.landmark}</span>
          </div>
        )}

        {(!customer.houseNumber && customer.address) && (
          <div className="grid grid-cols-3 gap-1">
            <span className="text-stone-500 font-semibold">Address:</span>
            <span className="col-span-2 font-medium text-stone-800 leading-snug">{customer.address}</span>
          </div>
        )}

        {customer.pincode && (
          <div className="grid grid-cols-3 gap-1">
            <span className="text-stone-500 font-semibold">Pincode:</span>
            <span className="col-span-2 font-mono font-bold text-stone-900">{customer.pincode}</span>
          </div>
        )}

        {customer.locationMode === 'gps' && customer.mapsLink && (
          <div className="grid grid-cols-3 gap-1 pt-1 border-t border-stone-200/60">
            <span className="text-stone-500 font-semibold">GPS Location:</span>
            <a
              href={customer.mapsLink}
              target="_blank"
              rel="noopener noreferrer"
              className="col-span-2 font-semibold text-emerald-700 underline flex items-center gap-1"
            >
              <span>View Map Location</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        )}

        {(customer.specialInstructions || customer.instructions) && (
          <div className="grid grid-cols-3 gap-1 pt-1 border-t border-stone-200/60">
            <span className="text-stone-500 font-semibold">Note:</span>
            <span className="col-span-2 italic text-amber-800 font-medium">
              "{customer.specialInstructions || customer.instructions}"
            </span>
          </div>
        )}
      </div>

      {/* Popup Blocked Fallback */}
      {popupBlocked && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 space-y-2 text-xs">
          <p className="text-amber-900 font-bold">
            Notice: If WhatsApp didn't open automatically, use the direct link below:
          </p>
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onWhatsAppOrderSent}
            className="inline-flex items-center gap-1.5 text-emerald-700 underline font-bold"
          >
            <span>Open WhatsApp manually</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <div className="pt-2">
            <button
              onClick={handleCopyMessage}
              className="inline-flex items-center gap-1.5 bg-stone-200 hover:bg-stone-300 text-stone-800 font-semibold px-3 py-1.5 rounded-lg text-xs transition-all"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Message Copied!' : 'Copy Order Text'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Action Buttons */}
      <div className="pt-3 grid grid-cols-1 sm:grid-cols-3 gap-2.5 border-t border-stone-200">
        <button
          type="button"
          onClick={onBack}
          className="sm:col-span-1 flex items-center justify-center gap-1.5 bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold py-3 px-3 rounded-xl text-xs sm:text-sm active:scale-95 transition-all"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Edit Details</span>
        </button>

        <button
          type="button"
          onClick={handleOrderWhatsApp}
          className="sm:col-span-2 flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold py-3 px-4 rounded-xl text-sm sm:text-base shadow-lg active:scale-95 transition-all"
        >
          <MessageCircle className="w-5 h-5 fill-white/20" />
          <span>Order on WhatsApp</span>
        </button>
      </div>

    </div>
  );
}
