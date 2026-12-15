"use client";
import { type FormEvent } from "react";
import { Check } from "lucide-react";
import { CancelButton, Caption, CreateButton, PasswordField } from "@mairie360/lib-components/primitives";

import AdministrationMutationForm from '@/modules/administration/components/AdministrationPage/components/AdministrationConsole/components/AdministrationMutationForm';
import type { AdministrationRole, AdministrationService } from '@/modules/administration/lib/administration-api';
import { PASSWORD_MAX_LENGTH } from '@/modules/administration/lib/text-constraints';
import { UserFields, type UserIdentityDraft } from '../UserFields';

export interface UserCreateDraft extends UserIdentityDraft { password: string }
export const emptyUserCreateDraft: UserCreateDraft = { first_name: "", last_name: "", email: "", phone_number: "", serviceId: "", roleId: "", password: "" };

/** The rule Core applies to the temporary password (MAIR-757), as the artifact words it. */
export const TEMPORARY_PASSWORD_HINT = "12 caractères minimum. Pas de mot de passe courant, ni l’adresse e-mail, le prénom ou le nom de l’utilisateur. À changer à la première connexion.";

/**
 * F06 (MAIR-1383, artifact « Nouvel utilisateur »): a new account with its service, its role and a temporary
 * password, required fields marked « * » and named in the footer.
 */
export const UserCreateForm = ({ form, roles, services, saving, onChange, onCancel, onSubmit }: { form: UserCreateDraft; roles: AdministrationRole[]; services: AdministrationService[]; saving: boolean; onChange: (field: keyof UserCreateDraft, value: string) => void; onCancel: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) => (
  <AdministrationMutationForm onSubmit={onSubmit} className="space-y-4">
    <UserFields prefix="create" form={form} services={services} roles={roles} roleRequired={roles.length > 0} onChange={onChange} />
    <PasswordField id="create-password" label="Mot de passe temporaire" required minLength={12} maxLength={PASSWORD_MAX_LENGTH} autoComplete="new-password"
      hint={TEMPORARY_PASSWORD_HINT} value={form.password} onChange={(event) => onChange("password", event.target.value)} />
    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--mairie-border)] pt-3.5">
      <Caption className="mr-auto">* Champs obligatoires</Caption>
      <CancelButton onClick={onCancel} />
      <CreateButton type="submit" icon={Check} label="Créer le compte" loading={saving} />
    </div>
  </AdministrationMutationForm>
);
