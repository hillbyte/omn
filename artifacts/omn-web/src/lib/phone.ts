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
  'united kingdom of great britain and northern ireland': 'GB',
  'great britain': 'GB',
  uae: 'AE',
  'south korea': 'KR',
  'north korea': 'KP',
  russia: 'RU',
  vietnam: 'VN',
  'czech republic': 'CZ',
  turkey: 'TR',
  turkiye: 'TR',
  iran: 'IR',
  syria: 'SY',
  palestine: 'PS',
  taiwan: 'TW',
  'ivory coast': 'CI',
  'cote d ivoire': 'CI',
  'democratic republic of the congo': 'CD',
  'republic of the congo': 'CG',
  bolivia: 'BO',
  venezuela: 'VE',
  moldova: 'MD',
  tanzania: 'TZ',
  laos: 'LA',
  brunei: 'BN',
  myanmar: 'MM',
  'cape verde': 'CV',
  swaziland: 'SZ',
  'east timor': 'TL',
  macedonia: 'MK',
}

function normalizeCountryName(countryName: string | null | undefined): string {
  return (
    countryName
      ?.normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLocaleLowerCase('en')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim() ?? ''
  )
}

const normalizedCountryAliases = new Map(
  Object.entries(countryAliases).map(([name, code]) => [normalizeCountryName(name), code]),
)
const countryCodeByName = new Map(
  phoneCountryOptions.map((country) => [normalizeCountryName(country.name), country.countryCode]),
)
const knownCountryCodes = new Set(phoneCountryOptions.map((country) => country.countryCode))

export function countryFlagEmoji(countryName: string | null | undefined): string | null {
  const normalized = normalizeCountryName(countryName)
  if (!normalized) return null
  const countryCode =
    normalizedCountryAliases.get(normalized) ?? countryCodeByName.get(normalized)
  if (!countryCode || !knownCountryCodes.has(countryCode)) return null
  if (!/^[A-Z]{2}$/.test(countryCode)) return null
  return [...countryCode]
    .map((letter) => String.fromCodePoint(0x1f1e6 + letter.charCodeAt(0) - 65))
    .join('')
}

export function defaultPhoneCountryCode(countryName: string | null | undefined): PhoneCountryCode {
  const normalized = normalizeCountryName(countryName)
  if (!normalized) return 'IN'

  const alias = normalizedCountryAliases.get(normalized)
  if (alias) return alias

  return (
    countryCodeByName.get(normalized) ??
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
