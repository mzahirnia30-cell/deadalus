// mergeSettings — the one rule that protects user data on the settings file.
//
// The renderer owns settings, but it can hold an un-hydrated (default) store for a
// moment after launch: clicking a theme, a density or a font size in that window
// used to persist a default-shaped object and silently delete `aiProviders`,
// `agentPermissions` and `chatConversations`. That is how the user's API providers
// kept vanishing — and with them, the chat's ability to answer.
//
// So the write boundary is defensive: incoming values win, keys the incoming object
// does not mention survive, and an EMPTY provider list is only accepted when the
// caller says it is deliberate (`providerWipe`), which `removeProvider` sets when the
// user deletes the last provider.
'use strict';

type Rec = Record<string, unknown>;

export interface MergeResult {
  merged: Rec;
  /** True when an empty incoming `aiProviders` was refused (stale write). */
  blockedWipe: boolean;
}

export function mergeSettings(disk: Rec, incoming: Rec): MergeResult {
  const { providerWipe, ...clean } = incoming;
  const merged: Rec = { ...disk, ...clean };

  const diskProviders = disk.aiProviders;
  const next = clean.aiProviders;
  const blockedWipe =
    providerWipe !== true &&
    Array.isArray(next) &&
    next.length === 0 &&
    Array.isArray(diskProviders) &&
    diskProviders.length > 0;

  if (blockedWipe) merged.aiProviders = diskProviders;
  return { merged, blockedWipe };
}
