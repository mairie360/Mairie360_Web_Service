// Text rules of the published BFF User admin contract (MAIR-514), carried by the inputs so the browser refuses a
// value before the BFF does: names ≤ 64 without `<` / `>`, e-mail ≤ 320, phone ≤ 32 made of digits, spaces, `.`,
// `-`, `(`, `)` and an optional leading `+`, password 12 to 255, role and group names ≤ 64, descriptions ≤ 2 000.

/** HTML `pattern` equivalent to the contract's `^[^<>]*$` (anchored by the browser, `v` flag). */
export const NO_MARKUP_PATTERN = "[^<>]*";
export const NO_MARKUP_HINT = "Les caractères < et > ne sont pas autorisés.";
/** HTML `pattern` equivalent to the contract's `^(?:\+?[\d\s.()-]+)?$`. */
export const PHONE_PATTERN = "(\\+?[\\d\\s.\\(\\)\\-]+)?";
export const PHONE_HINT = "Chiffres, espaces, points, tirets et parenthèses, avec un + initial facultatif (32 caractères maximum).";

/** MAIR-1421 (F2): what the user form accepts, shown under the phone field. */
export const PHONE_FORMAT_HINT = "Numéro français (06 12 34 56 78) ou international commençant par + (+33 6 12 34 56 78).";
/** MAIR-1421 (F2): the refusal of a phone number, named after its field. */
export const PHONE_INVALID_MESSAGE = "Téléphone : saisissez un numéro français à 10 chiffres (06 12 34 56 78) ou un numéro international commençant par + (+33 6 12 34 56 78).";

/** The phone of an account as Core reads it: `phone_country` and the digits of the number, or `null` to remove it. */
export type PhoneFields = { phone_number: string | null; phone_country?: string };

/**
 * MAIR-1421 (F2): the phone typed in the user form, in the form Core expects (country + national number, MAIR-480):
 * a French number (`06 12 34 56 78`, `6 12 34 56 78`) goes as `FR` + its digits, an international one (`+33 6 12 34 56
 * 78`) as `+` and its digits (Core reads its country from the calling code); an empty field removes the phone.
 * `null` when the value is neither: the form refuses it before any call, naming the phone.
 */
export function phoneFields(value: string | null | undefined): PhoneFields | null {
  const typed = (value ?? "").trim();
  if (!typed) return { phone_number: null };
  if (!/^\+?[\d\s.()-]+$/.test(typed)) return null;
  const digits = typed.replace(/[\s.()-]/g, "");
  if (/^\+[1-9]\d{7,14}$/.test(digits)) return { phone_number: digits };
  if (/^0[1-9]\d{8}$/.test(digits) || /^[1-9]\d{8}$/.test(digits)) return { phone_number: digits, phone_country: "FR" };
  return null;
}

export const NAME_MAX_LENGTH = 64;
export const EMAIL_MAX_LENGTH = 320;
export const PHONE_MAX_LENGTH = 32;
export const PASSWORD_MAX_LENGTH = 255;
export const DESCRIPTION_MAX_LENGTH = 2000;

/** Custom validity for a `<textarea>`, which has no `pattern` attribute. */
export function reportMarkupValidity(target: { value: string; setCustomValidity?: (message: string) => void }) {
  target.setCustomValidity?.(/[<>]/.test(target.value) ? NO_MARKUP_HINT : "");
}
