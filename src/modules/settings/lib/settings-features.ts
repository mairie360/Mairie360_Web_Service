// Frontend models only. They are deliberately separate from the published SDK.
export type SettingsPreferences = {
  messages: boolean; projects: boolean; calendar: boolean;
  theme: 'light' | 'dark' | 'system'; fontFamily: 'system' | 'sans' | 'serif';
  fontSize: number; density: 'compact' | 'normal' | 'comfortable';
  homePage: 'dashboard' | 'projects' | 'calendar' | 'messages'; autoOpenNotifications: boolean;
};
export interface SettingsFeaturePort {
  savePreferences?: (patch: Partial<SettingsPreferences>) => Promise<SettingsPreferences>;
  changePassword?: (current: string, next: string) => Promise<void>;
  revokeSession?: (id: string) => Promise<void>;
}

export const pendingSettingsPort: SettingsFeaturePort = {};
export const pendingFeatureMessage = 'Cette action n’est pas encore disponible. Votre saisie est conservée ; aucune modification du compte n’a été enregistrée.';

export function changedFields<T extends object>(baseline: T, draft: T): Partial<T> {
  return Object.fromEntries(Object.keys(draft).filter(key => baseline[key as keyof T] !== draft[key as keyof T]).map(key => [key, draft[key as keyof T]])) as Partial<T>;
}

/**
 * The rule the API applies (Mairie360_API `password_policy::MIN_LENGTH`, MAIR-1384): 12 to 255 characters. The BFF
 * contract still says 8, but a shorter password is refused upstream with a 400.
 */
export const MIN_PASSWORD_LENGTH = 12;

export function validatePassword(current: string, next: string, confirmation: string) {
  if (!current || !next || !confirmation) return 'Tous les champs de mot de passe sont obligatoires.';
  if (next.length < MIN_PASSWORD_LENGTH || next.length > 255) return `Le nouveau mot de passe doit contenir entre ${MIN_PASSWORD_LENGTH} et 255 caractères.`;
  if (next !== confirmation) return 'Les nouveaux mots de passe ne correspondent pas.';
  if (next === current) return 'Choisissez un mot de passe différent du mot de passe actuel.';
  return '';
}
