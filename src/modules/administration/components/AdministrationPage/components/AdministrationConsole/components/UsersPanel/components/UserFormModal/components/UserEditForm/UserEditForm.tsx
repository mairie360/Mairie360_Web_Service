"use client";
import { type FormEvent } from "react";
import { CancelButton, Caption, SaveButton } from "@mairie360/lib-components/primitives";

import AdministrationMutationForm from '@/modules/administration/components/AdministrationPage/components/AdministrationConsole/components/AdministrationMutationForm';
import type { AdministrationRole, AdministrationService } from '@/modules/administration/lib/administration-api';
import { UserFields, type UserIdentityDraft } from '../UserFields';

export type UserEditDraft = UserIdentityDraft;

/** F09: profile, service and single role of the selected user, laid out like the creation (the deletion lives in the record and the row). */
export const UserEditForm = ({ form, roles, services, saving, onChange, onCancel, onSubmit }: {
  form: UserEditDraft; roles: AdministrationRole[]; services: AdministrationService[]; saving: boolean;
  onChange: (field: keyof UserEditDraft, value: string) => void; onCancel: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) => (
  <AdministrationMutationForm onSubmit={onSubmit} className="space-y-4">
    <UserFields prefix="edit" form={form} services={services} roles={roles} withPhone onChange={onChange}
      roleHint="Modifier la sélection remplace les rôles actuels. Sans changement, ils sont conservés." />
    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--mairie-border)] pt-3.5">
      <Caption className="mr-auto">* Champs obligatoires</Caption>
      <CancelButton onClick={onCancel} />
      <SaveButton type="submit" label="Enregistrer" loading={saving} />
    </div>
  </AdministrationMutationForm>
);
