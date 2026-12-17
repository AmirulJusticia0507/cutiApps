type PasskeyOptions = { publicKey: Record<string, unknown> };

function fromBase64URL(value: string): ArrayBuffer {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(normalized + '='.repeat((4 - normalized.length % 4) % 4));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return bytes.buffer;
}

function toBase64URL(value: ArrayBuffer): string {
  const bytes = new Uint8Array(value);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decodeOptions(options: PasskeyOptions): PublicKeyCredentialCreationOptions | PublicKeyCredentialRequestOptions {
  const publicKey = { ...options.publicKey } as Record<string, unknown>;
  publicKey.challenge = fromBase64URL(publicKey.challenge as string);
  if (publicKey.user && typeof publicKey.user === 'object') {
    const user = { ...(publicKey.user as Record<string, unknown>) };
    user.id = fromBase64URL(user.id as string);
    publicKey.user = user;
  }
  for (const field of ['excludeCredentials', 'allowCredentials']) {
    const credentials = publicKey[field];
    if (Array.isArray(credentials)) {
      publicKey[field] = credentials.map((entry) => {
        const item = { ...(entry as Record<string, unknown>) };
        item.id = fromBase64URL(item.id as string);
        return item;
      });
    }
  }
  return publicKey as unknown as PublicKeyCredentialCreationOptions | PublicKeyCredentialRequestOptions;
}

function encodeCredential(credential: PublicKeyCredential): Record<string, unknown> {
  const response = credential.response;
  const encoded: Record<string, unknown> = {
    id: credential.id,
    rawId: toBase64URL(credential.rawId),
    type: credential.type,
    authenticatorAttachment: credential.authenticatorAttachment,
    clientExtensionResults: credential.getClientExtensionResults(),
  };
  if (response instanceof AuthenticatorAttestationResponse) {
    encoded.response = {
      attestationObject: toBase64URL(response.attestationObject),
      clientDataJSON: toBase64URL(response.clientDataJSON),
      transports: response.getTransports?.() ?? [],
    };
  } else if (response instanceof AuthenticatorAssertionResponse) {
    encoded.response = {
      authenticatorData: toBase64URL(response.authenticatorData),
      clientDataJSON: toBase64URL(response.clientDataJSON),
      signature: toBase64URL(response.signature),
      userHandle: response.userHandle ? toBase64URL(response.userHandle) : null,
    };
  } else {
    throw new Error('Browser tidak mengembalikan respons passkey yang valid.');
  }
  return encoded;
}

function ensurePasskeysAvailable() {
  if (!window.isSecureContext || !navigator.credentials || !window.PublicKeyCredential) {
    throw new Error('Passkey memerlukan browser modern dan koneksi HTTPS (localhost diizinkan).');
  }
}

export async function createPasskey(options: PasskeyOptions) {
  ensurePasskeysAvailable();
  const credential = await navigator.credentials.create({ publicKey: decodeOptions(options) as PublicKeyCredentialCreationOptions });
  if (!(credential instanceof PublicKeyCredential)) throw new Error('Pendaftaran passkey dibatalkan atau tidak didukung.');
  return encodeCredential(credential);
}

export async function getPasskey(options: PasskeyOptions) {
  ensurePasskeysAvailable();
  const credential = await navigator.credentials.get({ publicKey: decodeOptions(options) as PublicKeyCredentialRequestOptions });
  if (!(credential instanceof PublicKeyCredential)) throw new Error('Verifikasi passkey dibatalkan atau tidak didukung.');
  return encodeCredential(credential);
}
