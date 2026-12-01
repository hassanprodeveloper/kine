// Model catalog: loads manifests by glob, validates at boot (05 §4.1, 14 §2).
import { ModelManifestSchema, type ModelManifest } from "@kine/schema";
import type { CredentialMeta } from "./app/credentials";
import { kineError } from "./errors";
import { defaultRequest, evaluateRules } from "./providers/rules";

/** Whether a model can be used now: its provider has saved keys and every one tested `valid` (13 §2 step 4). */
export interface ModelAvailability {
  modelId: string;
  provider: string;
  available: boolean;
}

export interface Catalog {
  models(): ModelManifest[];
  get(id: string): ModelManifest | undefined;
  /** Availability per model from the saved keys' metadata (`CredentialsRepo.list()`). */
  availability(
    credentials: ReadonlyArray<
      Pick<CredentialMeta, "provider" | "kind" | "status">
    >,
    disabled?: readonly string[],
  ): ModelAvailability[];
}

/** Self-consistency: defaults satisfy the manifest's own block rules and sit inside their param bounds. */
export function checkManifestConsistency(m: ModelManifest): string[] {
  const problems: string[] = [];
  for (const p of m.params) {
    const d = p.default;
    if (p.type === "int" || p.type === "number") {
      if (typeof d !== "number")
        problems.push(`param ${p.key}: default is not a number`);
      else if (
        !p.options?.some((o) => o.value === d) && // documented sentinels (e.g. duration -1 = auto) may sit outside min/max
        ((p.min !== undefined && d < p.min) ||
          (p.max !== undefined && d > p.max))
      )
        problems.push(
          `param ${p.key}: default ${d} outside [${p.min}, ${p.max}]`,
        );
    } else if (
      p.type === "enum" &&
      p.options &&
      !p.options.some((o) => o.value === d)
    ) {
      problems.push(`param ${p.key}: default ${String(d)} not in options`);
    } else if (p.type === "bool" && typeof d !== "boolean") {
      problems.push(`param ${p.key}: default is not a boolean`);
    }
  }
  for (const i of evaluateRules(m, defaultRequest(m)))
    if (i.severity === "block")
      problems.push(`defaults violate rule ${i.ruleId}: ${i.message}`);
  return problems;
}

const hasManifest = (mod: unknown): mod is { manifest: unknown } =>
  typeof mod === "object" && mod !== null && "manifest" in mod;

/** `modules` = result of the eager `./providers/*\/models/*.ts` glob; each exports `manifest`. */
export function createCatalog(modules: Record<string, unknown>): Catalog {
  const byId = new Map<string, ModelManifest>();
  for (const [path, mod] of Object.entries(modules).sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const parsed = ModelManifestSchema.safeParse(
      hasManifest(mod) ? mod.manifest : undefined,
    );
    if (!parsed.success)
      throw kineError(
        "internal",
        `invalid model manifest ${path}: ${parsed.error.message}`,
      );
    const m = parsed.data;
    if (byId.has(m.id))
      throw kineError(
        "internal",
        `duplicate model manifest id ${m.id} (${path})`,
      );
    const problems = checkManifestConsistency(m);
    if (problems.length > 0)
      throw kineError(
        "internal",
        `inconsistent model manifest ${m.id}: ${problems.join("; ")}`,
      );
    byId.set(m.id, m);
  }
  return {
    models: () => [...byId.values()],
    get: (id) => byId.get(id),
    availability(credentials, disabled = []) {
      return [...byId.values()].map((m) => {
        const keys = credentials.filter((c) => c.provider === m.provider);
        return {
          modelId: m.id,
          provider: m.provider,
          available:
            !disabled.includes(m.id) &&
            keys.length > 0 &&
            keys.every((c) => c.status === "valid"),
        };
      });
    },
  };
}
