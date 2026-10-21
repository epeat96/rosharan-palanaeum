import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
export interface CredentialCipher {
  encrypt(key: string, binding: string): string;
  decrypt(value: string, binding: string): { key: string; needsRotation: boolean };
}
/** AES-GCM authenticates the session/user binding as well as the ciphertext. */
export function createCredentialCipher(keys: Uint8Array[]): CredentialCipher {
  if (!keys.length || keys.some(key => key.length !== 32)) throw new Error('Invalid session encryption configuration');
  const ring = keys.map(key => ({ key, id: createHash('sha256').update(key).digest('hex').slice(0, 16) }));
  return {
    encrypt(value, binding) {
      const iv = randomBytes(12), current = ring[0];
      const cipher = createCipheriv('aes-256-gcm', current.key, iv);
      cipher.setAAD(Buffer.from(binding));
      const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
      return ['v1', current.id, iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join('.');
    },
    decrypt(value, binding) {
      const [version, id, iv, tag, encrypted, extra] = value.split('.');
      const selected = ring.find(key => key.id === id);
      if (version !== 'v1' || !selected || !iv || !tag || !encrypted || extra) throw new Error('Session credential unavailable');
      const decipher = createDecipheriv('aes-256-gcm', selected.key, Buffer.from(iv, 'base64url'));
      decipher.setAAD(Buffer.from(binding)); decipher.setAuthTag(Buffer.from(tag, 'base64url'));
      return { key: Buffer.concat([decipher.update(Buffer.from(encrypted, 'base64url')), decipher.final()]).toString('utf8'), needsRotation: id !== ring[0].id };
    },
  };
}
