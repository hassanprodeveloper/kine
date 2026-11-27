import * as z from "zod";

export const UlidSchema = z.ulid();
export type Ulid = z.infer<typeof UlidSchema>;

/** V1 has one client (03-api-contract §1). */
export const LOCAL_DESKTOP_CLIENT_ID = "local-desktop";
