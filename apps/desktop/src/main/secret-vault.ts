// Main-process SecretVault (12 §2, Q-1-28): wraps Electron's async safeStorage. Ciphertext is stored by
// the engine in app.db; main keeps nothing. No plaintext fallback: unavailable -> encrypt fails.
export interface SafeStorageLike {
  isAsyncEncryptionAvailable(): Promise<boolean>;
  encryptStringAsync(plainText: string): Promise<Buffer>;
  decryptStringAsync(encrypted: Buffer): Promise<{ shouldReEncrypt: boolean; result: string }>;
}

/** Thrown with fixed messages only: never the plaintext or ciphertext. */
export class SecretVaultError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SecretVaultError';
  }
}

export class SecretVault {
  constructor(private readonly safeStorage: SafeStorageLike) {}

  async encrypt(plaintext: string): Promise<{ ciphertextB64: string }> {
    if (!(await this.safeStorage.isAsyncEncryptionAvailable())) {
      throw new SecretVaultError('Secure storage is not available on this system');
    }
    const buf = await this.safeStorage.encryptStringAsync(plaintext);
    return { ciphertextB64: buf.toString('base64') };
  }

  async decrypt(ciphertextB64: string): Promise<{ plaintext: string; shouldReEncrypt: boolean }> {
    if (!(await this.safeStorage.isAsyncEncryptionAvailable())) {
      throw new SecretVaultError('secure storage is unavailable on this system');
    }
    let out: { shouldReEncrypt: boolean; result: string };
    try {
      out = await this.safeStorage.decryptStringAsync(Buffer.from(ciphertextB64, 'base64'));
    } catch {
      throw new SecretVaultError('stored key could not be decrypted');
    }
    return { plaintext: out.result, shouldReEncrypt: out.shouldReEncrypt };
  }
}
