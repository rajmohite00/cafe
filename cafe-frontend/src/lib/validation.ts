const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const PINCODE_REGEX = /^[1-9][0-9]{5}$/;
const INDIAN_MOBILE_REGEX = /^[6-9][0-9]{9}$/;
const REPEATED_DIGITS_REGEX = /^(\d)\1{9}$/;

export function normalizeIndianPhone(raw: string): { valid: boolean; phone: string; error: string } {
  let digits = raw.replace(/[\s\-().+]/g, '');
  if (digits.startsWith('91') && digits.length === 12) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0') && digits.length === 11) {
    digits = digits.slice(1);
  }

  if (!/^\d{10}$/.test(digits)) {
    return { valid: false, phone: digits, error: 'Phone number must be exactly 10 digits.' };
  }
  if (!INDIAN_MOBILE_REGEX.test(digits)) {
    return { valid: false, phone: digits, error: 'Enter a valid 10-digit Indian mobile number (starting with 6–9).' };
  }
  if (REPEATED_DIGITS_REGEX.test(digits)) {
    return { valid: false, phone: digits, error: 'Please enter a real phone number (repeated digits not allowed).' };
  }
  return { valid: true, phone: digits, error: '' };
}

export function validateEmail(raw: string): { valid: boolean; email: string; error: string } {
  const email = raw.trim().toLowerCase();
  if (!EMAIL_REGEX.test(email)) {
    return { valid: false, email, error: 'Please enter a valid email address.' };
  }
  return { valid: true, email, error: '' };
}

export function validatePincodeFormat(raw: string): { valid: boolean; pincode: string; error: string } {
  const pincode = raw.trim();
  if (!PINCODE_REGEX.test(pincode)) {
    return { valid: false, pincode, error: 'Enter a valid 6-digit Indian PIN code (cannot start with 0).' };
  }
  if (/^(\d)\1{5}$/.test(pincode) && pincode !== '111111') {
    return { valid: false, pincode, error: 'Please enter a real Indian PIN code.' };
  }
  return { valid: true, pincode, error: '' };
}
