export function field(form: FormData, name: string, maximum = 200) {
  const value = form.get(name);
  if (typeof value !== 'string' || value.length > maximum) throw new Error(`Check ${name}.`);
  return value.trim();
}
export function email(form: FormData) {
  const value = field(form, 'emailAddress', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new Error('Enter a valid email address.');
  return value;
}
export function password(form: FormData, name = 'password', newPassword = true) {
  const value = form.get(name);
  if (typeof value !== 'string' || value.length < (newPassword ? 12 : 1)) throw new Error('Use a password with at least 12 characters.');
  if (new TextEncoder().encode(value).byteLength > 72) throw new Error('Your password is too long. Use up to 72 basic characters, or fewer accented characters and emoji.');
  return value;
}
export function person(form: FormData) {
  const firstName = field(form, 'firstName', 80), lastName = field(form, 'lastName', 80), phoneNumber = field(form, 'phoneNumber', 30);
  if (!firstName || !lastName) throw new Error('Enter your first and last name.');
  if (phoneNumber && !/^[+()\d .-]{5,30}$/.test(phoneNumber)) throw new Error('Enter a valid phone number.');
  return { firstName, lastName, phoneNumber };
}
export function address(form: FormData) {
  const input = { fullName: field(form, 'fullName', 160), streetLine1: field(form, 'streetLine1'), streetLine2: field(form, 'streetLine2'), city: field(form, 'city', 100), province: field(form, 'province', 100), postalCode: field(form, 'postalCode', 20), countryCode: field(form, 'countryCode', 2), phoneNumber: field(form, 'phoneNumber', 30) };
  if (!input.fullName || !input.streetLine1 || !input.city || !input.postalCode || !/^[A-Z]{2}$/.test(input.countryCode)) throw new Error('Complete your name, street, city, postal code and country.');
  if (input.phoneNumber && !/^[+()\d .-]{5,30}$/.test(input.phoneNumber)) throw new Error('Enter a valid phone number.');
  return input;
}
