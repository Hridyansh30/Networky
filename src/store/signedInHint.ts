// A hint for public/gate.js, the front door: "this browser is signed in", so
// the bare address opens the problems instead of the landing page. It holds
// no secret and grants nothing; the session itself is the httpOnly cookie.
// Only the front-door choice depends on it.
import type { AccountStatus } from './accountStore';

export const SIGNED_IN_HINT = 'networky:signed-in';

/** Keep the hint in step with the account status. Loading and "no server" leave it as it is. */
export function syncSignedInHint(status: AccountStatus) {
  try {
    if (status === 'signed-in') localStorage.setItem(SIGNED_IN_HINT, '1');
    else if (status === 'guest') localStorage.removeItem(SIGNED_IN_HINT);
  } catch {
    // Storage blocked: the front door shows the landing page, nothing breaks.
  }
}
