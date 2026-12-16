// Transfers between the browser and the object storage, through the presigned URLs the BFF hands out (course
// files of the e-learning, files of the messages). The only `fetch` of this front to another origin: no session
// cookie is sent (`credentials: 'omit'`), and the CSP only opens `connect-src` to ELEARNING_STORAGE_ORIGIN.

/** What the BFF answers to sign an upload. */
export interface SignedUpload {
  uploadUrl: string;
  method: string;
  headers?: Record<string, string>;
}

/** Why a transfer failed: an address that is not http(s), no answer, or a refusal of the storage. */
export type ObjectStorageFailure = 'unsafe' | 'network' | 'refused';

export class ObjectStorageError extends Error {
  readonly failure: ObjectStorageFailure;

  constructor(failure: ObjectStorageFailure) {
    super(`Object storage transfer failed: ${failure}`);
    this.name = 'ObjectStorageError';
    this.failure = failure;
  }
}

/** Only an absolute http(s) address receives or gives a file. */
function storageTarget(address: string) {
  try {
    const url = new URL(address);
    return ['https:', 'http:'].includes(url.protocol) && url.hostname ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** Sends `body` to a presigned `PUT`, with the signed headers. */
export async function putSignedObject(signed: SignedUpload, body: Blob, signal?: AbortSignal) {
  const target = signed.method === 'PUT' ? storageTarget(signed.uploadUrl) : undefined;
  if (!target) throw new ObjectStorageError('unsafe');
  const headers = new Headers();
  for (const [name, value] of Object.entries(signed.headers ?? {})) {
    // The browser sets the length of the body itself (a forbidden header name).
    if (typeof value === 'string' && name.toLowerCase() !== 'content-length') headers.set(name, value);
  }
  let response: Response;
  try {
    response = await fetch(target, { method: 'PUT', headers, body, credentials: 'omit', signal });
  } catch {
    throw new ObjectStorageError('network');
  }
  if (!response.ok) throw new ObjectStorageError('refused');
}

/** Reads the file behind a presigned `GET`. */
export async function getSignedObject(url: string, signal?: AbortSignal): Promise<Blob> {
  const target = storageTarget(url);
  if (!target) throw new ObjectStorageError('unsafe');
  let response: Response;
  try {
    response = await fetch(target, { credentials: 'omit', signal });
  } catch {
    throw new ObjectStorageError('network');
  }
  if (!response.ok) throw new ObjectStorageError('refused');
  return response.blob();
}
