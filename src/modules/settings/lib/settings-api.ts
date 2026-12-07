import type { SettingsBootstrap, SettingsProfile, SettingsProfilePatch, SettingsAppearancePatch, SettingsGeneralPatch, SettingsNotificationsPatch, SettingsPasskey, SettingsPasskeyRegister, SettingsTwoFactorDisable, SettingsTwoFactorSetup, SettingsTwoFactorStatus, SettingsPasswordChange } from '@mairie360/bff-mairie360-openapi/model';
import { BffRequestError, bffSettings } from './bff-client';
import type { GlobalSearchSource } from '@mairie360/lib-components/shell';

// Types of the published BFF_Settings contract (@mairie360/bff-settings-openapi, exact version pinned in package.json).
export type { SettingsBootstrap, SettingsProfile, SettingsProfilePatch, SettingsPasskey, SettingsTwoFactorSetup, SettingsTwoFactorStatus };

// Page calls to BFF_Settings, the only BFF of this front. Every call is a generated operation of the published
// package: no path string lives here (tests/network-contract.test.cjs and tests/settings.bff-mocks.test.cjs check it).

export async function loadSettings(signal?: AbortSignal) {
  try {
    return (await bffSettings.getSettingsBootstrap({ signal })).data;
  } catch (error) {
    // Axios reports a cancelled read as CanceledError; callers rely on the signal's own AbortError.
    signal?.throwIfAborted();
    throw error;
  }
}

export async function saveProfile(patch: SettingsProfilePatch) {
  return (await bffSettings.patchSettingsProfile(patch)).data;
}

/** Sends the photo already converted by `toProfilePhoto` (WebP, 256 × 256, at most 100 KiB). */
export async function saveProfilePhoto(photo: Blob) {
  await bffSettings.putSettingsProfilePhoto(photo, { headers: { 'Content-Type': 'application/octet-stream' } });
}

export async function removeProfilePhoto() {
  await bffSettings.deleteSettingsProfilePhoto();
}

/** The stored photo, or `null` when the agent has none (404). */
export async function loadProfilePhoto(signal?: AbortSignal): Promise<Blob | null> {
  try {
    const { data } = await bffSettings.getSettingsProfilePhoto({ signal, headers: { Accept: 'image/webp' } });
    return (data as unknown) instanceof Blob ? data as unknown as Blob : null;
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof BffRequestError && error.status === 404) return null;
    throw error;
  }
}

export async function saveAppearance(patch: SettingsAppearancePatch) {
  return (await bffSettings.patchSettingsAppearance(patch)).data;
}

export async function saveGeneral(patch: SettingsGeneralPatch) {
  return (await bffSettings.patchSettingsGeneral(patch)).data;
}

export async function saveNotifications(patch: SettingsNotificationsPatch) {
  return (await bffSettings.patchSettingsNotifications(patch)).data;
}

// Second factor (MAIR-807): status, enrolment (secret then first code), backup codes, deactivation.
export async function loadTwoFactor() {
  return (await bffSettings.getSettings2fa()).data;
}

export async function startTwoFactor() {
  return (await bffSettings.postSettings2faSetup()).data;
}

export async function confirmTwoFactor(code: string) {
  return (await bffSettings.postSettings2faConfirm({ code })).data;
}

export async function regenerateBackupCodes(code: string) {
  return (await bffSettings.postSettings2faBackupCodes({ code })).data;
}

export async function disableTwoFactor(body: SettingsTwoFactorDisable) {
  await bffSettings.postSettings2faDisable(body);
}

// Passkeys (MAIR-811): list, creation options, registration of the browser answer, deletion.
export async function loadPasskeys() {
  return (await bffSettings.getSettingsPasskeys()).data;
}

/** The proof asked before a passkey is added: a session alone never starts one. */
export type PasskeyProof = { current_password: string } | { code: string };

export async function passkeyOptions(proof: PasskeyProof) {
  // The pinned contract does not declare this body yet, so the generated operation sends none: the proof rides on
  // `transformRequest` until the contract that declares it is pinned.
  const body = JSON.stringify(proof);
  return (await bffSettings.postSettingsPasskeysOptions({ transformRequest: [() => body], headers: { 'Content-Type': 'application/json' } })).data;
}

export async function registerPasskey(body: SettingsPasskeyRegister) {
  return (await bffSettings.postSettingsPasskeys(body)).data;
}

export async function deletePasskey(id: number) {
  await bffSettings.deleteSettingsPasskeysId(id);
}

// Settings V2 (MAIR-823): password change and session revocation, through BFF_Settings.
export async function changePassword(body: SettingsPasswordChange) {
  await bffSettings.postSettingsPassword(body);
}

/** Ends one session of the agent; answers the sessions and the history read again. */
export async function revokeSession(id: string) {
  return (await bffSettings.deleteSettingsSessionsId(id)).data;
}

/** Ends every session but the current one; answers the sessions, the history and how many were ended. */
export async function revokeOtherSessions() {
  return (await bffSettings.postSettingsSessionsRevokeOthers()).data;
}

/**
 * Source of the global search of the shared header: `GET /search` of BFF_Settings, which searches every module
 * for the agent. A cancelled call rejects with the signal's own AbortError, like `loadSettings`.
 */
export const searchEverywhere: GlobalSearchSource = async (query, signal) => {
  try {
    return (await bffSettings.getSearch({ q: query.trim() }, { signal })).data;
  } catch (error) {
    signal.throwIfAborted();
    throw error;
  }
};
