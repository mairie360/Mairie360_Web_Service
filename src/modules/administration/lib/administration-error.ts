import { InvalidAdministrationResponseError } from "./administration-response";
import { BffRequestError } from "./bff-client";
import type { BffErrorDetail } from "./bff-client";

const FIELD_LABELS: Readonly<Record<string, string>> = {
  first_name: "Prénom",
  last_name: "Nom",
  email: "Adresse e-mail",
  phone_number: "Téléphone",
  phone_country: "Pays du téléphone",
  password: "Mot de passe",
  new_password: "Nouveau mot de passe",
  name: "Nom",
  description: "Description",
  role_id: "Rôle",
  role_ids: "Rôles",
  user_ids: "Membres",
};

function translateDetail(message: string): string {
  if (/Must not contain < or >/.test(message)) return "ne doit pas contenir les caractères < ou >";
  if (/^Expected a phone number/.test(message)) return "chiffres, espaces, points, tirets, parenthèses et un + initial seulement";
  if (/^Invalid email/.test(message)) return "adresse e-mail invalide";
  const max = message.match(/at most (\d+) character|<=(\d+) characters/);
  if (max) return `${max[1] ?? max[2]} caractères maximum`;
  const min = message.match(/at least (\d+) character|>=(\d+) characters/);
  if (min) return (min[1] ?? min[2]) === "1" ? "ne doit pas être vide" : `${min[1] ?? min[2]} caractères minimum`;
  if (/^Required$/.test(message)) return "requis";
  return message;
}

/** `body.first_name` → `Prénom : ne doit pas contenir les caractères < ou >` (MAIR-514). */
export function describeValidationDetail({ path, message }: BffErrorDetail): string {
  const field = path?.split(".").filter((part) => part && part !== "body" && !/^\d+$/.test(part))[0];
  const text = translateDetail(message);
  return field ? `${FIELD_LABELS[field] ?? field} : ${text}` : text;
}

/** MAIR-1421 (F2): a value refused before any call, its message naming its field (« Téléphone : … »). */
export class AdministrationFieldError extends Error {
  readonly field: string;

  constructor(field: string, message: string) {
    super(message);
    this.name = "AdministrationFieldError";
    this.field = field;
  }
}

/**
 * MAIR-1421 (F2): the field a 400 without details names in its envelope, Core's « Invalid `phone_number`: … » relayed by
 * the BFF; `null` when the message names none.
 */
export function refusedField(error: BffRequestError): string | null {
  return error.serviceMessage?.match(/Invalid `([a-z_]+)`/)?.[1] ?? null;
}

const REFUSED_FIELD_REASONS: Readonly<Record<string, string>> = {
  phone_number: "ce numéro n’est pas valide (06 12 34 56 78 ou +33 6 12 34 56 78)",
  phone_country: "le pays du numéro n’est pas valide",
  email: "adresse e-mail invalide",
};

/** « Téléphone : ce numéro n’est pas valide (…) » for a 400 naming `phone_number`. */
function describeRefusedField(field: string): string {
  return `${FIELD_LABELS[field] ?? field} : ${REFUSED_FIELD_REASONS[field] ?? "valeur refusée"}`;
}

/** Core API refused the password (MAIR-757); `alsoCheck` names another field Core may have refused without details. */
export class PasswordPolicyError extends Error {
  constructor(alsoCheck?: string) {
    super(
      "Le mot de passe n’est pas accepté : utilisez au moins 12 caractères, évitez les mots de passe courants et n’y mettez ni l’adresse e-mail, ni le prénom, ni le nom de l’utilisateur."
        + (alsoCheck ? ` Vérifiez aussi ${alsoCheck}.` : ""),
    );
    this.name = "PasswordPolicyError";
  }
}

/** MAIR-1506: the only 409 of an account creation (Core `UserAlreadyExists`): another account holds the address. */
export class EmailAlreadyUsedError extends Error {
  constructor() {
    super("Cette adresse e-mail est déjà utilisée par un autre compte. Saisissez-en une autre.");
    this.name = "EmailAlreadyUsedError";
  }
}

/** The message of a BFF that does not answer (5xx), which some areas word in their own terms (MAIR-1383). */
export const SERVICE_UNAVAILABLE = "Le service d’administration est momentanément indisponible. Réessayez plus tard.";

/** Keep service diagnostics out of the administrator-facing interface. */
export function administrationErrorMessage(error: unknown): string {
  if (error instanceof InvalidAdministrationResponseError || error instanceof PasswordPolicyError || error instanceof EmailAlreadyUsedError || error instanceof AdministrationFieldError) return error.message;
  if (error instanceof BffRequestError) {
    switch (error.status) {
      case 401:
        return "Authentification requise. Reconnectez-vous au portail Mairie360.";
      case 403:
        return "Votre compte ne possède pas les droits d’administration nécessaires.";
      case 400:
      case 422:
        if (error.details.length > 0) {
          const lines = [...new Set(error.details.map(describeValidationDetail))];
          return `La demande n’a pas pu être traitée. Vérifiez les champs signalés : ${lines.join(" ; ")}.`;
        }
        {
          const field = refusedField(error);
          if (field) return `La demande n’a pas pu être traitée. Vérifiez le champ signalé : ${describeRefusedField(field)}.`;
        }
        return "La demande n’a pas pu être traitée. Vérifiez les informations saisies puis réessayez.";
      case 404:
        return "Ces informations ne sont plus disponibles. Actualisez la page puis réessayez.";
      case 409:
        return "Cette action entre en conflit avec une modification récente. Actualisez la page puis réessayez.";
      case 429:
        return "Trop de demandes ont été envoyées. Patientez un instant puis réessayez.";
      default:
        return SERVICE_UNAVAILABLE;
    }
  }

  if (error instanceof TypeError) {
    return "Impossible de joindre le service d’administration. Vérifiez votre connexion puis réessayez.";
  }

  return "L’opération n’a pas pu aboutir. Réessayez ou contactez votre administrateur.";
}
