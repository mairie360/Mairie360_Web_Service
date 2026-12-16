"use client";
import { EmailField, PhoneField, SelectField, TextField } from "@mairie360/lib-components/primitives";

import { EMAIL_MAX_LENGTH, NAME_MAX_LENGTH, NO_MARKUP_HINT, NO_MARKUP_PATTERN, PHONE_FORMAT_HINT, PHONE_HINT, PHONE_MAX_LENGTH, PHONE_PATTERN } from '@/modules/administration/lib/text-constraints';
import type { AdministrationRole, AdministrationService } from '@/modules/administration/lib/administration-api';

/** The account fields both user forms share; the phone is only in the edition (the artifact's creation has none). */
export interface UserIdentityDraft { first_name: string; last_name: string; email: string; phone_number: string; serviceId: string; roleId: string }

export interface UserFieldsProps<T extends UserIdentityDraft> {
  prefix: "create" | "edit";
  form: T;
  services: AdministrationService[];
  roles: AdministrationRole[];
  /** Creation: a role is chosen with the account (required). Edition: « Aucun rôle » stays possible. */
  roleRequired?: boolean;
  roleHint?: string;
  /** The phone field (edition only). */
  withPhone?: boolean;
  onChange: (field: keyof UserIdentityDraft, value: string) => void;
}

/**
 * MAIR-1383 (artifact « Nouvel utilisateur »): first and last name side by side, the e-mail (identifier of the
 * account), the phone in the edition only, then the service and the role side by side. Required fields carry the
 * lib asterisk; the contract constraints stay on the inputs. `prefix` keeps the historical ids (`create-*`, `edit-*`).
 */
export const UserFields = <T extends UserIdentityDraft>({ prefix, form, services, roles, roleRequired = false, roleHint, withPhone = false, onChange }: UserFieldsProps<T>) => (
  <>
    <div className="grid gap-4 sm:grid-cols-2">
      <TextField id={`${prefix}-first-name`} label="Prénom" icon={null} required autoComplete="off" maxLength={NAME_MAX_LENGTH} pattern={NO_MARKUP_PATTERN} title={NO_MARKUP_HINT}
        value={form.first_name} onChange={(event) => onChange("first_name", event.target.value)} />
      <TextField id={`${prefix}-last-name`} label="Nom" icon={null} required autoComplete="off" maxLength={NAME_MAX_LENGTH} pattern={NO_MARKUP_PATTERN} title={NO_MARKUP_HINT}
        value={form.last_name} onChange={(event) => onChange("last_name", event.target.value)} />
    </div>
    <EmailField id={`${prefix}-email`} required autoComplete="off" maxLength={EMAIL_MAX_LENGTH} placeholder="prenom.nom@mairie.fr"
      hint="Utilisée pour la connexion et les notifications." value={form.email} onChange={(event) => onChange("email", event.target.value)} />
    {withPhone && (
      <PhoneField id={`${prefix}-phone`} hint={PHONE_FORMAT_HINT} maxLength={PHONE_MAX_LENGTH} pattern={PHONE_PATTERN} title={PHONE_HINT}
        value={form.phone_number} onChange={(event) => onChange("phone_number", event.target.value)} />
    )}
    <div className="grid gap-4 sm:grid-cols-2">
      <SelectField<string> id={`${prefix}-service`} label="Service" placeholder="Aucun service" value={form.serviceId}
        options={services.map((service) => ({ value: String(service.id), label: service.name }))} onChange={(value) => onChange("serviceId", value)} />
      <SelectField<string> id={`${prefix}-role`} label="Rôle" required={roleRequired} placeholder={roleRequired ? "Choisir un rôle" : "Aucun rôle"} hint={roleHint}
        value={form.roleId} options={roles.map((role) => ({ value: String(role.id), label: role.name }))} onChange={(value) => onChange("roleId", value)} />
    </div>
  </>
);
