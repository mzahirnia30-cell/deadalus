// sandbox — pure path-guard logic for agent filesystem access.
// No Electron/node imports: compiles standalone for unit tests.
// Rule: the agent may touch paths inside GRANTED folders (or attached files)
// only. With `computer` ON, the whole machine is allowed — that switch IS the
// consent, and every access is logged as a visible thinking step.
'use strict';

export type SandboxReason =
  | 'permission-off' // `folders` switch is OFF
  | 'no-folders-granted'
  | 'outside-granted';

export interface SandboxCheck {
  ok: boolean;
  reason?: SandboxReason;
}

/** Normalize separators, strip trailing slashes. Case-insensitive compare (fine for this use on posix too). */
export function normalizePath(p: string): string {
  let n = String(p || '').replace(/\\/g, '/').trim();
  n = n.replace(/\/{2,}/g, '/');
  if (n.length > 1) n = n.replace(/\/+$/, '');
  return n.toLowerCase();
}

/** True when `target` equals `root` or lives underneath it. */
export function isWithinAny(root: string, target: string): boolean {
  const r = normalizePath(root);
  const t = normalizePath(target);
  if (!r || !t) return false;
  if (t === r) return true;
  return t.startsWith(r.endsWith('/') ? r : r + '/');
}

/**
 * Sandbox decision for one absolute path.
 * @param target absolute path the agent wants to touch
 * @param grantedFolders absolute roots granted via the folder picker
 * @param opts.allowAll `computer` switch — full machine access
 * @param opts.foldersPermission whether the `folders` switch is ON
 * @param opts.extraPaths additional explicitly-granted files (chat attachments)
 */
export function checkPathSandbox(
  target: string,
  grantedFolders: string[],
  opts?: { allowAll?: boolean; foldersPermission?: boolean; extraPaths?: string[] }
): SandboxCheck {
  if (opts?.allowAll) return { ok: true };
  if (opts?.foldersPermission === false) return { ok: false, reason: 'permission-off' };
  const extras = (opts?.extraPaths || []).map(normalizePath);
  const t = normalizePath(target);
  if (t && extras.includes(t)) return { ok: true };
  if (!grantedFolders.length) return { ok: false, reason: 'no-folders-granted' };
  for (const root of grantedFolders) {
    if (isWithinAny(root, target)) return { ok: true };
  }
  return { ok: false, reason: 'outside-granted' };
}

/** Human-facing message for a failed sandbox check (used in tool errors). */
export function sandboxErrorMessage(reason: SandboxReason | undefined): string {
  switch (reason) {
    case 'permission-off':
      return 'Filesystem access is OFF — flip the "Folders" power switch in the 🛡 Permissions drawer.';
    case 'no-folders-granted':
      return 'No folder is granted yet — attach a project folder with 📁 in the composer (or flip "Computer" for full access).';
    default:
      return 'Path is outside every granted folder — attach its folder with 📁, or flip "Computer" for full access.';
  }
}
