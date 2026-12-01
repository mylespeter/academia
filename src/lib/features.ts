import "server-only";
import { getSetting } from "@/lib/db";
import { disabledFor, EMPTY_FEATURES, FEATURES, type FeatureConfig, type FeatureKey } from "@/lib/features-shared";

export async function getFeatureConfig(): Promise<FeatureConfig> {
  const v = await getSetting<Partial<FeatureConfig>>("features");
  return { ...EMPTY_FEATURES, ...v, teacher: v.teacher || {}, student: v.student || {}, allow: v.allow || {} };
}

export async function disabledFeatures(user: { id: string; role: string }): Promise<FeatureKey[]> {
  if (user.role === "admin") return [];
  return disabledFor(await getFeatureConfig(), user.role, user.id);
}

export const FEATURE_KEYS: string[] = FEATURES.map((f) => f.key);
