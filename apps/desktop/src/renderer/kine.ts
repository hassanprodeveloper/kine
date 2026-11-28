import { createKineClient, type KineClient } from '@kine/schema/client';

let client: KineClient | null = null;

/** The one KineClient over the preload bridge (03 §6). */
export function getKine(): KineClient {
  client ??= createKineClient(window.kine);
  return client;
}
