import { FEATURE_KEYS } from '@/constants/marketing/landing';

/** Inverse of the landing card links, shared by articles and the feature catalogue. */
export function featureOrigin(destination: string) {
  return FEATURE_KEYS.find(card => card.href === destination)?.id;
}

export function withFeatureOrigins<T extends { id: string }>(features: readonly T[]) {
  return features.map(feature => ({ ...feature, origin: featureOrigin(`/features#${feature.id}`) }));
}
