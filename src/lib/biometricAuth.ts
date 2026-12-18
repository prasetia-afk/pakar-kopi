import { base64UrlToBytes, bytesToBase64Url } from '../domain/appLockEngine';

export async function isPlatformBiometricSupported(): Promise<boolean> {
  if (typeof window === 'undefined' || !window.isSecureContext) return false;
  if (typeof PublicKeyCredential === 'undefined' || !navigator.credentials) return false;
  try {
    if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
    return false;
  } catch {
    return false;
  }
}

function mapBiometricError(err: unknown): string {
  const name = (err as { name?: string })?.name || '';
  if (name === 'NotAllowedError') {
    return 'Verifikasi Face ID / Sidik Jari dibatalkan atau ditolak oleh perangkat.';
  }
  if (name === 'SecurityError') {
    return 'Fitur biometrik tidak diizinkan pada pratinjau tersemat ini. Buka aplikasi langsung di tab browser atau gunakan PIN 4 digit.';
  }
  if (name === 'NotSupportedError' || name === 'InvalidStateError') {
    return 'Perangkat atau browser ini belum mendukung autentikasi Face ID / Sidik Jari. Gunakan PIN 4 digit.';
  }
  return err instanceof Error ? err.message : 'Gagal mengakses sensor biometrik perangkat.';
}

export async function enrollPlatformBiometric(params: {
  uid: string;
  userEmail: string;
  displayName: string;
}): Promise<{ credentialId: string }> {
  if (typeof navigator === 'undefined' || !navigator.credentials || typeof PublicKeyCredential === 'undefined') {
    throw new Error('Browser ini tidak mendukung WebAuthn Face ID / Sidik Jari.');
  }

  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const userIdBytes = new TextEncoder().encode(params.uid.slice(0, 64));

  try {
    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: 'Buku Pakar Kopi',
        },
        user: {
          id: userIdBytes,
          name: params.userEmail || params.uid,
          displayName: params.displayName || 'Pengguna Buku Pakar Kopi',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 60000,
        attestation: 'none',
      },
    })) as PublicKeyCredential | null;

    if (!credential || !credential.rawId) {
      throw new Error('Pendaftaran biometrik tidak menghasilkan kredensial.');
    }

    return {
      credentialId: bytesToBase64Url(new Uint8Array(credential.rawId)),
    };
  } catch (err) {
    throw new Error(mapBiometricError(err));
  }
}

export async function verifyPlatformBiometric(credentialId: string): Promise<boolean> {
  if (!credentialId || typeof navigator === 'undefined' || !navigator.credentials) {
    throw new Error('Kredensial biometrik tidak ditemukan pada perangkat ini.');
  }
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const idBytes = base64UrlToBytes(credentialId);
  const idBuffer = idBytes.buffer.slice(idBytes.byteOffset, idBytes.byteOffset + idBytes.byteLength) as ArrayBuffer;

  try {
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [
          {
            id: idBuffer,
            type: 'public-key',
            transports: ['internal'],
          },
        ],
        userVerification: 'required',
        timeout: 60000,
      },
    });
    return Boolean(assertion);
  } catch (err) {
    throw new Error(mapBiometricError(err));
  }
}
