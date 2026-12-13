export type AuthReturnPath = '/account' | '/dashboard'

export function parseAuthReturnPath(value: string | null | undefined): AuthReturnPath {
  return value === '/account' ? '/account' : '/dashboard'
}
