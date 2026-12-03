const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const PINCODE_REGEX = /^[1-9][0-9]{5}$/;
const INDIAN_MOBILE_REGEX = /^[6-9][0-9]{9}$/;
const REPEATED_DIGITS_REGEX = /^(\d)\1{9}$/;

/**
 * Strip whitespace, +91 / 91 / leading 0, hyphens and parentheses,
 * then verify an authentic 10-digit Indian mobile number (starts with 6-9, not all identical digits).
 */
function normalizeAndValidatePhone(raw) {
  if (typeof raw !== 'string' && typeof raw !== 'number') {
    return { valid: false, phone: '', error: 'Phone number is required.' };
  }
  let digits = String(raw).replace(/[\s\-().+]/g, '');
  if (digits.startsWith('91') && digits.length === 12) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0') && digits.length === 11) {
    digits = digits.slice(1);
  }

  if (!/^\d{10}$/.test(digits)) {
    return { valid: false, phone: digits, error: 'Phone number must be exactly 10 digits.' };
  }
  if (!INDIAN_MOBILE_REGEX.test(digits)) {
    return { valid: false, phone: digits, error: 'Enter a valid 10-digit Indian mobile number (starting with 6, 7, 8, or 9).' };
  }
  if (REPEATED_DIGITS_REGEX.test(digits)) {
    return { valid: false, phone: digits, error: 'Please enter a real phone number (repeated digits are not allowed).' };
  }
  return { valid: true, phone: digits, error: null };
}

function validateEmail(raw) {
  if (typeof raw !== 'string') return { valid: false, email: '', error: 'Email is required.' };
  const email = raw.trim().toLowerCase();
  if (!EMAIL_REGEX.test(email)) {
    return { valid: false, email, error: 'Please enter a valid email address.' };
  }
  return { valid: true, email, error: null };
}

function validatePincode(raw) {
  if (typeof raw !== 'string' && typeof raw !== 'number') {
    return { valid: false, pincode: '', error: 'PIN code is required.' };
  }
  const pincode = String(raw).trim();
  if (!PINCODE_REGEX.test(pincode)) {
    return { valid: false, pincode, error: 'PIN code must be a valid 6-digit Indian postal code (cannot start with 0).' };
  }
  if (/^(\d)\1{5}$/.test(pincode) && pincode !== '111111') {
    return { valid: false, pincode, error: 'Please enter a valid Indian PIN code.' };
  }
  return { valid: true, pincode, error: null };
}

function sanitizeString(str) {
  if (typeof str !== 'string') return str;
  return str
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/on\w+\s*=\s*(['"]).*?\1/gi, '')
    .trim();
}

/**
 * Recursively strip MongoDB operators ($...) and dot-notation keys to prevent NoSQL injection.
 */
function sanitizeObject(obj) {
  if (Array.isArray(obj)) {
    return obj.map(sanitizeObject);
  }
  if (obj && typeof obj === 'object' && !(obj instanceof Date)) {
    const clean = {};
    for (const [key, value] of Object.entries(obj)) {
      if (key.startsWith('$') || key.includes('.')) continue;
      clean[key] = sanitizeObject(value);
    }
    return clean;
  }
  if (typeof obj === 'string') {
    return sanitizeString(obj);
  }
  return obj;
}

module.exports = {
  normalizeAndValidatePhone,
  validateEmail,
  validatePincode,
  sanitizeString,
  sanitizeObject,
};
