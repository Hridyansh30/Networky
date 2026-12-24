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

/** True when this learner must sign in before submitting. Waits for the account check. */
export async function submitNeedsSignIn(): Promise<boolean> {
  const { useAccountStore } = await import('./accountStore');
  await useAccountStore.getState().load();
  const { status, meta } = useAccountStore.getState();
  return status === 'guest' && !!(meta?.signIn.github || meta?.signIn.dev);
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
