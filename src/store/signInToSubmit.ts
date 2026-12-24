// Submitting needs an account, like LeetCode: Run stays free for everyone (it
// grades in this browser and records nothing), but Submit and locking in a
// predict answer are what earn a solve, XP and a place on the leaderboard,
// so they go on the learner's account.
//
// Only where signing in is possible. With no server (a static copy, `npm run
// dev` without a database, the server down) or a server with no sign-in set
// up, there is no account to sign in to, so Submit grades in this browser as
// before.
//
// accountStore is imported lazily: it imports problemStore itself, and a
// module cycle at load time would leave one of them undefined.

import type { AccountStatus, Meta } from './accountStore';

/**
 * Accounts are the record here: a server with sign-in set up. Then a guest
 * gets no records at all (no solves, XP, progress or statuses shown) until
 * they sign in, and Submit asks them to. Run and drafts stay.
 */
export function accountsRequired(status: AccountStatus, meta: Meta | null): boolean {
  return status === 'guest' && !!(meta?.signIn.github || meta?.signIn.dev);
}

/**
 * Whether progress, XP and statuses are shown: signed in (the account's), or
 * no accounts here at all (this browser's, as in phase 5). Not while still
 * checking, so a guest never sees numbers flash up.
 */
export function tracksProgress(status: AccountStatus): boolean {
  return status === 'signed-in' || status === 'unavailable';
}

/** True when this learner must sign in before submitting. Waits for the account check. */
export async function submitNeedsSignIn(): Promise<boolean> {
  const { useAccountStore } = await import('./accountStore');
  await useAccountStore.getState().load();
  const { status, meta } = useAccountStore.getState();
  return accountsRequired(status, meta);
}

/** What the sign-in prompt says, and whether it can send the learner to GitHub. */
export function signInPrompt(github: boolean) {
  return {
    title: 'Sign in to submit',
    message: github
      ? 'Run is free and stays open. Submitting checks the hidden tests too and records your solve, XP and leaderboard place on your account. You come back to this problem after signing in.'
      : 'Submitting records your solve on an account. Use the dev sign-in in the top bar, then submit again.',
    confirmLabel: github ? 'Sign in with GitHub' : 'OK',
  };
}
