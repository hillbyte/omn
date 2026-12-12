import {
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode,
} from 'libphonenumber-js/max'

export type PhoneCountryCode = CountryCode

export interface PhoneCountryOption {
  countryCode: PhoneCountryCode
  callingCode: string
  name: string
}

const countryNames = new Intl.DisplayNames(['en'], { type: 'region' })

export const phoneCountryOptions: PhoneCountryOption[] = getCountries()
  .map((countryCode) => ({
    countryCode,
    callingCode: getCountryCallingCode(countryCode),
    name: countryNames.of(countryCode) ?? countryCode,
  }))
  .sort((a, b) => a.name.localeCompare(b.name))

const countryAliases: Record<string, PhoneCountryCode> = {
  usa: 'US',
  'united states of america': 'US',
  uk: 'GB',
  'great britain': 'GB',
  uae: 'AE',
  'south korea': 'KR',
  'north korea': 'KP',
  russia: 'RU',
  vietnam: 'VN',
  'czech republic': 'CZ',
}

export function defaultPhoneCountryCode(countryName: string | null | undefined): PhoneCountryCode {
  const normalized = countryName?.trim().toLocaleLowerCase() ?? ''
  if (!normalized) return 'IN'

  const alias = countryAliases[normalized]
  if (alias) return alias

  return (
    phoneCountryOptions.find((country) => country.name.toLocaleLowerCase() === normalized)?.countryCode ??
    'IN'
  )
}

export function parsePhoneNumberDraft(
  value: string | null | undefined,
  fallbackCountryCode: PhoneCountryCode,
): { countryCode: PhoneCountryCode; nationalNumber: string } {
  const raw = value?.trim() ?? ''
  if (!raw) return { countryCode: fallbackCountryCode, nationalNumber: '' }

  try {
    const parsed = parsePhoneNumberFromString(raw, fallbackCountryCode)
    if (parsed) {
      return {
        countryCode: parsed.country ?? fallbackCountryCode,
        nationalNumber: parsed.nationalNumber,
      }
    }
  } catch {
    // Keep legacy values visible so a manager can correct them.
  }

  return { countryCode: fallbackCountryCode, nationalNumber: raw }
}

export function normalizePhoneNumber(
  value: string,
  countryCode: PhoneCountryCode,
): string | null {
  const raw = value.trim()
  if (!raw) return null

  try {
    const parsed = parsePhoneNumberFromString(raw, countryCode)
    return parsed?.isValid() ? parsed.number : null
  } catch {
    return null
  }
}
