import type { ReactNode } from 'react';

/** A labelled input. The label is real text above the control (never a placeholder), so it survives autofill and zoom. */
export function Field({ id, label, wide = false, hint, children }: { id: string; label: string; wide?: boolean; hint?: string; children: ReactNode }) {
  return (
    <label className={`ad-field${wide ? ' ad-field--wide' : ''}`} htmlFor={id}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

type AddressValues = { fullName?: string | null; streetLine1?: string | null; streetLine2?: string | null; city?: string | null; province?: string | null; postalCode?: string | null; countryCode?: string | null; phoneNumber?: string | null };

export function AddressFieldset({ values = {}, countries, prefix = 'address' }: { values?: AddressValues; countries: { code: string; name: string }[]; prefix?: string }) {
  const list = countries.length ? countries : [{ code: 'IN', name: 'India' }];
  return (
    <div className="ad-form-grid">
      <Field id={`${prefix}-name`} label="Full name" wide><input id={`${prefix}-name`} name="fullName" autoComplete="name" defaultValue={values.fullName ?? ''} required maxLength={160} /></Field>
      <Field id={`${prefix}-street`} label="Street address" wide><input id={`${prefix}-street`} name="streetLine1" autoComplete="address-line1" defaultValue={values.streetLine1 ?? ''} required maxLength={200} /></Field>
      <Field id={`${prefix}-street2`} label="Apartment, suite, etc. (optional)" wide><input id={`${prefix}-street2`} name="streetLine2" autoComplete="address-line2" defaultValue={values.streetLine2 ?? ''} maxLength={200} /></Field>
      <Field id={`${prefix}-city`} label="City"><input id={`${prefix}-city`} name="city" autoComplete="address-level2" defaultValue={values.city ?? ''} required maxLength={100} /></Field>
      <Field id={`${prefix}-province`} label="State / province"><input id={`${prefix}-province`} name="province" autoComplete="address-level1" defaultValue={values.province ?? ''} maxLength={100} /></Field>
      <Field id={`${prefix}-postal`} label="Postal code"><input id={`${prefix}-postal`} name="postalCode" autoComplete="postal-code" inputMode="numeric" defaultValue={values.postalCode ?? ''} required maxLength={20} /></Field>
      <Field id={`${prefix}-country`} label="Country">
        <select id={`${prefix}-country`} name="countryCode" autoComplete="country" defaultValue={values.countryCode ?? 'IN'} required>{list.map(country => <option key={country.code} value={country.code}>{country.name}</option>)}</select>
      </Field>
      <Field id={`${prefix}-phone`} label="Phone for the courier (optional)" wide><input id={`${prefix}-phone`} name="phoneNumber" type="tel" autoComplete="tel" defaultValue={values.phoneNumber ?? ''} maxLength={30} /></Field>
    </div>
  );
}
