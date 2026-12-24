import { useAccountStore } from '../store/accountStore';
import { Icon } from './icons';

/**
 * The one sign-in offer for a guest where accounts exist (no records before
 * an account: see store/signInToSubmit.ts). GitHub when it is set up;
 * otherwise the dev sign-in box in the top bar (local development).
 */
export function SignInCard({ title, text }: { title: string; text: string }) {
  const status = useAccountStore((s) => s.status);
  const github = useAccountStore((s) => !!s.meta?.signIn.github);
  if (status === 'loading') return <section className="rail-card" aria-busy="true" />;
  return (
    <section className="rail-card track-card">
      <h2>{title}</h2>
      <p className="muted">{text}</p>
      {github ? (
        <button className="btn btn-primary resume" onClick={() => useAccountStore.getState().signIn()}>
          Sign in with GitHub <Icon.ArrowRight size={16} />
        </button>
      ) : (
        <p className="muted small">Use the dev sign-in at the top of the page.</p>
      )}
    </section>
  );
}
