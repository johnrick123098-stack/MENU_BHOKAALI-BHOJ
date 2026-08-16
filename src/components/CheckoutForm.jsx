import React, { useState, useEffect } from 'react';
import {
  User, Phone, MapPin, FileText, ArrowLeft, ArrowRight,
  AlertCircle, LocateFixed, Loader2, CheckCircle2,
  Navigation, XCircle, Hash, Building2, Compass, Sparkles
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import {
  haversineDistance,
  reverseGeocode,
  getDistanceInfo,
  isPincodeServiceable,
  RESTAURANT_LAT,
  RESTAURANT_LNG,
  SERVICEABLE_PINCODES,
} from '../utils/distanceUtils';
import {
  getSavedProfile,
  saveDeliveryProfile,
  normalizePhoneNumber,
} from '../utils/deliveryStorage';
import { formatCustomerAddressString } from '../utils/createWhatsAppMessage';

/**
 * FRONTEND-ONLY LOCALSTORAGE DELIVERY DETAILS FORM:
 * Customer delivery details are persisted locally in browser localStorage on the current device.
 *
 * LIMITATION NOTE:
 * Saved addresses are available ONLY on the browser/device where they were saved.
 * They will NOT automatically sync to another phone, laptop, incognito session, or different browser.
 * This storage layer is abstracted cleanly so a future backend database (e.g., REST API / Firebase / Supabase)
 * can replace it seamlessly without rewriting the frontend form components.
 */

export default function CheckoutForm({ onBack, onContinue }) {
  const { customer, updateCustomerDetails, totalAmount } = useCart();

  const [formData, setFormData] = useState({
    fullName: customer.fullName || customer.name || '',
    phoneNumber: customer.phoneNumber || customer.phone || '',
    buildingName: customer.buildingName || '',
    area: customer.area || '',
    landmark: customer.landmark || '',
    pincode: customer.pincode || '',
    specialInstructions: customer.specialInstructions || customer.instructions || '',
    
    // GPS & Location derived state
    coords: customer.coords || null,
    locationMode: customer.locationMode || 'none', // 'none' | 'gps' | 'manual'
    distanceKm: customer.distanceKm || null,
    distanceCharge: customer.distanceCharge || 0,
    mapsLink: customer.mapsLink || null,
    detectedAddress: customer.detectedAddress || '',
    outOfRange: false,
  });

  const [errors, setErrors] = useState({});
  const [gpsState, setGpsState] = useState('idle'); // 'idle' | 'fetching' | 'success' | 'error'
  const [gpsError, setGpsError] = useState('');

  // State for returning customer saved profile prompt
  const [savedProfileFound, setSavedProfileFound] = useState(null);
  const [promptDismissed, setPromptDismissed] = useState(false);

  // ─── Check for saved profile when phone number changes ─────────────────────
  useEffect(() => {
    const cleanPhone = normalizePhoneNumber(formData.phoneNumber);
    if (cleanPhone && cleanPhone.length === 10 && !promptDismissed) {
      const profile = getSavedProfile(cleanPhone);
      if (profile) {
        setSavedProfileFound(profile);
      } else {
        setSavedProfileFound(null);
      }
    } else {
      setSavedProfileFound(null);
    }
  }, [formData.phoneNumber, promptDismissed]);

  // ─── Distance badge helper ───────────────────────────────────────────────────
  const getDistanceBadge = () => {
    if (formData.locationMode !== 'gps' || formData.distanceKm === null) return null;
    const info = getDistanceInfo(formData.distanceKm);
    if (!info.allowed) {
      return { color: 'rose', icon: <XCircle className="w-3.5 h-3.5" />, text: `${formData.distanceKm.toFixed(1)} km — Out of delivery range` };
    }
    if (info.distanceCharge > 0) {
      return { color: 'amber', icon: <Navigation className="w-3.5 h-3.5" />, text: `${formData.distanceKm.toFixed(1)} km — +₹${info.distanceCharge} distance charge` };
    }
    return { color: 'emerald', icon: <CheckCircle2 className="w-3.5 h-3.5" />, text: `${formData.distanceKm.toFixed(1)} km — No extra charge` };
  };

  // ─── GPS fetch handler ───────────────────────────────────────────────────────
  const handleFetchLocation = () => {
    if (!navigator.geolocation) {
      setGpsError('Your browser does not support GPS location. Please enter your address manually.');
      setGpsState('error');
      return;
    }

    setGpsState('fetching');
    setGpsError('');

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude: lat, longitude: lng } = position.coords;
        const distKm = haversineDistance(lat, lng, RESTAURANT_LAT, RESTAURANT_LNG);
        const distInfo = getDistanceInfo(distKm);
        const mapsLink = `https://maps.google.com/?q=${lat},${lng}`;

        let detectedAddr = '';
        let detectedPincode = formData.pincode;
        let detectedArea = formData.area;

        try {
          const url = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&addressdetails=1`;
          const res = await fetch(url, { headers: { 'Accept-Language': 'en' } });
          if (res.ok) {
            const data = await res.json();
            const addr = data.address || {};
            
            detectedAddr = data.display_name || '';
            if (addr.postcode && /^\d{6}$/.test(addr.postcode)) {
              detectedPincode = addr.postcode;
            }
            if (!detectedArea) {
              detectedArea = [addr.suburb, addr.neighbourhood, addr.road, addr.city_district || addr.city].filter(Boolean).join(', ');
            }
          }
        } catch (e) {
          // Reverse geocode failed silently — GPS coordinates still saved
        }

        setFormData((prev) => ({
          ...prev,
          coords: { lat, lng },
          locationMode: 'gps',
          distanceKm: distKm,
          distanceCharge: distInfo.distanceCharge,
          mapsLink,
          detectedAddress: detectedAddr,
          pincode: detectedPincode || prev.pincode,
          area: prev.area || detectedArea,
          outOfRange: !distInfo.allowed,
        }));

        setErrors((prev) => ({ ...prev, pincode: null, buildingName: null, area: null }));
        setGpsState('success');
      },
      (err) => {
        let msg = 'Unable to get your location. ';
        if (err.code === 1) msg += 'Location access was denied. Please allow location access or enter your address manually below.';
        else if (err.code === 2) msg += 'Location is unavailable. Please enter your address manually below.';
        else msg += 'Request timed out. Please enter your address manually below.';
        setGpsError(msg);
        setGpsState('error');
      },
      { timeout: 12000, maximumAge: 60000, enableHighAccuracy: true }
    );
  };

  // ─── Use Saved Details Handler ───────────────────────────────────────────────
  const handleApplySavedProfile = () => {
    if (!savedProfileFound) return;

    setFormData((prev) => ({
      ...prev,
      fullName: savedProfileFound.fullName || prev.fullName,
      phoneNumber: savedProfileFound.phoneNumber || prev.phoneNumber,
      buildingName: savedProfileFound.buildingName || prev.buildingName,
      area: savedProfileFound.area || prev.area,
      landmark: savedProfileFound.landmark || prev.landmark,
      pincode: savedProfileFound.pincode || prev.pincode,
      specialInstructions: savedProfileFound.specialInstructions || prev.specialInstructions,
      coords: savedProfileFound.latitude && savedProfileFound.longitude ? { lat: savedProfileFound.latitude, lng: savedProfileFound.longitude } : prev.coords,
      detectedAddress: savedProfileFound.detectedAddress || prev.detectedAddress,
    }));

    setSavedProfileFound(null);
    setPromptDismissed(true);
    setErrors({});
  };

  // ─── Form field change handler ───────────────────────────────────────────────
  const handleChange = (field, value) => {
    setFormData((prev) => ({
      ...prev,
      [field]: value,
    }));

    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: null }));
    }
  };

  // ─── Validation ──────────────────────────────────────────────────────────────
  const validate = () => {
    const newErrors = {};

    if (!formData.fullName.trim()) {
      newErrors.fullName = 'Please enter your full name.';
    }

    const cleanPhone = normalizePhoneNumber(formData.phoneNumber);
    if (!formData.phoneNumber.trim()) {
      newErrors.phoneNumber = 'Please enter your phone number.';
    } else if (cleanPhone.length !== 10 || !/^[6-9]\d{9}$/.test(cleanPhone)) {
      newErrors.phoneNumber = 'Please enter a valid 10-digit mobile number.';
    }

    if (!formData.buildingName.trim()) {
      newErrors.buildingName = 'Building / Apartment Name is required.';
    }

    if (!formData.area.trim()) {
      newErrors.area = 'Area / Locality is required.';
    }

    // Pincode validation
    const cleanPin = formData.pincode.trim();
    if (!cleanPin) {
      newErrors.pincode = 'Pincode is required.';
    } else if (!/^\d{6}$/.test(cleanPin)) {
      newErrors.pincode = 'Enter a valid 6-digit pincode.';
    } else if (!isPincodeServiceable(cleanPin)) {
      newErrors.pincode = `Sorry, we don't deliver to pincode ${cleanPin}. We serve: ${SERVICEABLE_PINCODES.join(', ')} only.`;
    }

    // GPS out-of-range block
    if (formData.locationMode === 'gps' && formData.outOfRange) {
      newErrors.area = `Your location is ${formData.distanceKm?.toFixed(1)} km away. We only deliver within 5 km of our restaurant.`;
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // ─── Submit Handler ──────────────────────────────────────────────────────────
  const handleSubmit = (e) => {
    e.preventDefault();
    if (validate()) {
      const formattedAddress = formatCustomerAddressString(formData);

      const customerPayload = {
        name: formData.fullName.trim(),
        fullName: formData.fullName.trim(),
        phone: formData.phoneNumber.trim(),
        phoneNumber: formData.phoneNumber.trim(),
        buildingName: formData.buildingName.trim(),
        area: formData.area.trim(),
        landmark: formData.landmark.trim(),
        pincode: formData.pincode.trim(),
        address: formattedAddress,
        instructions: formData.specialInstructions.trim(),
        specialInstructions: formData.specialInstructions.trim(),

        // Location data
        coords: formData.coords,
        locationMode: formData.locationMode,
        distanceKm: formData.distanceKm,
        distanceCharge: formData.distanceCharge,
        mapsLink: formData.mapsLink,
        detectedAddress: formData.detectedAddress,
        latitude: formData.coords?.lat || null,
        longitude: formData.coords?.lng || null,
      };

      // 1. Save profile to localStorage under normalized phone number key
      saveDeliveryProfile(customerPayload);

      // 2. Update Cart Context customer state
      updateCustomerDetails(customerPayload);

      // 3. Proceed to Order Review step
      onContinue();
    }
  };

  const distanceBadge = getDistanceBadge();

  const badgeClasses = {
    emerald: 'bg-emerald-50 border-emerald-300 text-emerald-800',
    amber: 'bg-amber-50 border-amber-300 text-amber-800',
    rose: 'bg-rose-50 border-rose-300 text-rose-700',
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 text-stone-900">

      {/* Step Header */}
      <div className="bg-orange-50 border border-orange-200/80 rounded-xl p-3.5 flex items-center justify-between">
        <div>
          <h3 className="font-bold font-serif text-base text-stone-900">
            Complete Your Order
          </h3>
          <p className="text-xs text-stone-600">
            Enter your details for fast delivery confirmation
          </p>
        </div>
        <div className="text-right">
          <span className="text-[10px] uppercase font-bold text-stone-400 block">Total</span>
          <span className="text-lg font-extrabold text-orange-700">₹{totalAmount}</span>
        </div>
      </div>

      {/* Full Name */}
      <div className="space-y-1">
        <label className="block text-xs font-bold text-stone-800 uppercase tracking-wider flex items-center gap-1.5">
          <User className="w-3.5 h-3.5 text-orange-700" />
          Full Name <span className="text-rose-600">*</span>
        </label>
        <input
          type="text"
          value={formData.fullName}
          onChange={(e) => handleChange('fullName', e.target.value)}
          placeholder="e.g. Deepak Kumar"
          className={`w-full px-3.5 py-2.5 rounded-xl border text-sm transition-all outline-none ${
            errors.fullName
              ? 'border-rose-500 bg-rose-50/30 focus:ring-2 focus:ring-rose-200'
              : 'border-stone-300 focus:border-orange-600 focus:ring-2 focus:ring-orange-100 bg-white'
          }`}
        />
        {errors.fullName && (
          <p className="text-xs text-rose-600 flex items-center gap-1 mt-1 font-medium">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{errors.fullName}</span>
          </p>
        )}
      </div>

      {/* Phone Number */}
      <div className="space-y-1">
        <label className="block text-xs font-bold text-stone-800 uppercase tracking-wider flex items-center gap-1.5">
          <Phone className="w-3.5 h-3.5 text-orange-700" />
          Phone Number <span className="text-rose-600">*</span>
        </label>
        <input
          type="tel"
          maxLength={10}
          value={formData.phoneNumber}
          onChange={(e) => handleChange('phoneNumber', e.target.value.replace(/\D/g, ''))}
          placeholder="e.g. 9876543210"
          className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-mono transition-all outline-none ${
            errors.phoneNumber
              ? 'border-rose-500 bg-rose-50/30 focus:ring-2 focus:ring-rose-200'
              : 'border-stone-300 focus:border-orange-600 focus:ring-2 focus:ring-orange-100 bg-white'
          }`}
        />
        {errors.phoneNumber && (
          <p className="text-xs text-rose-600 flex items-center gap-1 mt-1 font-medium">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{errors.phoneNumber}</span>
          </p>
        )}
      </div>

      {/* Returning Customer Saved Profile Notification Prompt */}
      {savedProfileFound && !promptDismissed && (
        <div className="bg-amber-50 border-2 border-amber-300 rounded-xl p-3 space-y-2 text-xs text-amber-900 shadow-sm animate-fade-in">
          <div className="flex items-start gap-2">
            <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-stone-900">Saved delivery details found</p>
              <p className="text-stone-600 text-[11px] mt-0.5">
                We found a saved address profile for <strong>{savedProfileFound.phoneNumber}</strong> on this device ({savedProfileFound.buildingName}, {savedProfileFound.area}).
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleApplySavedProfile}
              className="flex-1 bg-orange-700 hover:bg-orange-800 text-white font-bold py-1.5 px-3 rounded-lg text-xs transition-colors shadow-xs"
            >
              Use Saved Details
            </button>
            <button
              type="button"
              onClick={() => setPromptDismissed(true)}
              className="bg-stone-200 hover:bg-stone-300 text-stone-800 font-semibold py-1.5 px-3 rounded-lg text-xs transition-colors"
            >
              Enter New Details
            </button>
          </div>
        </div>
      )}

      {/* ─── Location & Geolocation Section ─────────────────────────────────── */}
      <div className="space-y-2 pt-1 border-t border-stone-200">
        <label className="block text-xs font-bold text-stone-800 uppercase tracking-wider flex items-center gap-1.5">
          <Compass className="w-3.5 h-3.5 text-orange-700" />
          Location Options
        </label>

        {/* GPS Fetch Button */}
        <button
          type="button"
          onClick={handleFetchLocation}
          disabled={gpsState === 'fetching'}
          className={`w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border-2 border-dashed text-xs sm:text-sm font-bold transition-all active:scale-95 ${
            gpsState === 'fetching'
              ? 'border-orange-300 bg-orange-50 text-orange-400 cursor-not-allowed'
              : gpsState === 'success'
              ? 'border-emerald-400 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
              : 'border-orange-400 bg-orange-50 text-orange-700 hover:bg-orange-100 hover:border-orange-500'
          }`}
        >
          {gpsState === 'fetching' ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Detecting location…</span>
            </>
          ) : gpsState === 'success' ? (
            <>
              <CheckCircle2 className="w-4 h-4" />
              <span>Location detected! Tap to refresh</span>
            </>
          ) : (
            <>
              <LocateFixed className="w-4 h-4" />
              <span>📍 Use My Location</span>
            </>
          )}
        </button>

        {/* GPS Error */}
        {gpsState === 'error' && gpsError && (
          <div className="bg-amber-50 border border-amber-300 rounded-xl px-3 py-2 text-xs text-amber-900 flex items-start gap-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
            <span className="leading-snug">{gpsError}</span>
          </div>
        )}

        {/* Detected Address Display */}
        {formData.detectedAddress && (
          <div className="bg-stone-50 border border-stone-200 rounded-xl p-2.5 text-xs space-y-1">
            <span className="font-semibold text-stone-500 text-[10px] uppercase block">
              Detected GPS Address
            </span>
            <p className="text-stone-800 leading-snug line-clamp-2">
              {formData.detectedAddress}
            </p>
          </div>
        )}

        {/* Distance badge after GPS success */}
        {distanceBadge && (
          <div className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold ${badgeClasses[distanceBadge.color]}`}>
            {distanceBadge.icon}
            <span>{distanceBadge.text}</span>
          </div>
        )}

        <div className="flex items-center gap-2 text-stone-400 text-[10px] uppercase tracking-wider font-semibold py-1">
          <div className="flex-1 h-px bg-stone-200" />
          <span>Address Details</span>
          <div className="flex-1 h-px bg-stone-200" />
        </div>
      </div>

      {/* Building / Apartment Name */}
      <div className="space-y-1">
        <label className="block text-xs font-bold text-stone-800 uppercase tracking-wider flex items-center gap-1.5">
          <Building2 className="w-3.5 h-3.5 text-orange-700" />
          Building / Apartment Name <span className="text-rose-600">*</span>
        </label>
        <input
          type="text"
          value={formData.buildingName}
          onChange={(e) => handleChange('buildingName', e.target.value)}
          placeholder="e.g. Flat 302, ABC Heights, Galaxy Apts"
          className={`w-full px-3.5 py-2.5 rounded-xl border text-sm transition-all outline-none ${
            errors.buildingName
              ? 'border-rose-500 bg-rose-50/30 focus:ring-2 focus:ring-rose-200'
              : 'border-stone-300 focus:border-orange-600 focus:ring-2 focus:ring-orange-100 bg-white'
          }`}
        />
        {errors.buildingName && (
          <p className="text-xs text-rose-600 flex items-center gap-1 mt-1 font-medium">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{errors.buildingName}</span>
          </p>
        )}
      </div>

      {/* Area / Locality */}
      <div className="space-y-1">
        <label className="block text-xs font-bold text-stone-800 uppercase tracking-wider flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-orange-700" />
          Area / Locality <span className="text-rose-600">*</span>
        </label>
        <input
          type="text"
          value={formData.area}
          onChange={(e) => handleChange('area', e.target.value)}
          placeholder="e.g. Sector 49, Sainik Colony"
          className={`w-full px-3.5 py-2.5 rounded-xl border text-sm transition-all outline-none ${
            errors.area
              ? 'border-rose-500 bg-rose-50/30 focus:ring-2 focus:ring-rose-200'
              : 'border-stone-300 focus:border-orange-600 focus:ring-2 focus:ring-orange-100 bg-white'
          }`}
        />
        {errors.area && (
          <p className="text-xs text-rose-600 flex items-center gap-1 mt-1 font-medium">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{errors.area}</span>
          </p>
        )}
      </div>

      {/* Landmark (optional) */}
      <div className="space-y-1">
        <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider flex items-center gap-1.5">
          <Navigation className="w-3.5 h-3.5 text-stone-500" />
          Landmark <span className="text-stone-400 font-normal lowercase">(optional)</span>
        </label>
        <input
          type="text"
          value={formData.landmark}
          onChange={(e) => handleChange('landmark', e.target.value)}
          placeholder="e.g. Near Main Market, Behind School"
          className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 focus:border-orange-600 focus:ring-2 focus:ring-orange-100 bg-white text-sm outline-none transition-all"
        />
      </div>

      {/* Pincode Field */}
      <div className="space-y-1">
        <label className="block text-xs font-bold text-stone-800 uppercase tracking-wider flex items-center gap-1.5">
          <Hash className="w-3.5 h-3.5 text-orange-700" />
          Pincode <span className="text-rose-600">*</span>
          <span className="text-stone-400 font-normal lowercase ml-1">(we serve: {SERVICEABLE_PINCODES.join(', ')})</span>
        </label>
        <input
          type="text"
          inputMode="numeric"
          maxLength={6}
          value={formData.pincode}
          onChange={(e) => handleChange('pincode', e.target.value.replace(/\D/g, ''))}
          placeholder="e.g. 201304"
          className={`w-full px-3.5 py-2.5 rounded-xl border text-sm transition-all outline-none font-mono tracking-widest ${
            errors.pincode
              ? 'border-rose-500 bg-rose-50/30 focus:ring-2 focus:ring-rose-200'
              : formData.pincode.length === 6 && isPincodeServiceable(formData.pincode)
              ? 'border-emerald-400 bg-emerald-50/40 focus:ring-2 focus:ring-emerald-100'
              : 'border-stone-300 focus:border-orange-600 focus:ring-2 focus:ring-orange-100 bg-white'
          }`}
        />
        {errors.pincode ? (
          <p className="text-xs text-rose-600 flex items-start gap-1 mt-1 font-medium">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{errors.pincode}</span>
          </p>
        ) : formData.pincode.length === 6 && isPincodeServiceable(formData.pincode) ? (
          <p className="text-xs text-emerald-700 flex items-center gap-1 mt-1 font-medium">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>Great! We deliver to pincode {formData.pincode}.</span>
          </p>
        ) : null}
      </div>

      {/* Delivery Zone Information Note */}
      <div className="bg-stone-50 border border-stone-200 rounded-xl px-3 py-2 text-[11px] text-stone-500 leading-snug">
        🛵 We deliver within <strong className="text-stone-700">5 km</strong> of our restaurant.
        Orders beyond <strong className="text-stone-700">2 km</strong> carry a <strong className="text-orange-700">₹20 distance charge</strong>.
      </div>

      {/* Special Instructions */}
      <div className="space-y-1">
        <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider flex items-center gap-1.5">
          <FileText className="w-3.5 h-3.5 text-stone-500" />
          Special Instructions <span className="text-stone-400 font-normal lowercase">(optional)</span>
        </label>
        <input
          type="text"
          value={formData.specialInstructions}
          onChange={(e) => handleChange('specialInstructions', e.target.value)}
          placeholder="e.g. Ring bell twice, leave with security if unavailable"
          className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 focus:border-orange-600 focus:ring-2 focus:ring-orange-100 bg-white text-sm outline-none transition-all"
        />
      </div>

      {/* Action Buttons */}
      <div className="pt-3 grid grid-cols-2 gap-3 border-t border-stone-200">
        <button
          type="button"
          onClick={onBack}
          className="w-full flex items-center justify-center gap-1.5 bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold py-3 px-4 rounded-xl text-xs sm:text-sm active:scale-95 transition-all"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Cart</span>
        </button>

        <button
          type="submit"
          disabled={formData.locationMode === 'gps' && formData.outOfRange}
          className={`w-full flex items-center justify-center gap-1.5 font-bold py-3 px-4 rounded-xl text-xs sm:text-sm shadow-md active:scale-95 transition-all ${
            formData.locationMode === 'gps' && formData.outOfRange
              ? 'bg-stone-300 text-stone-500 cursor-not-allowed shadow-none'
              : 'bg-orange-700 hover:bg-orange-800 text-white'
          }`}
        >
          <span>Continue</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

    </form>
  );
}
