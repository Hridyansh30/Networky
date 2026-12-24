import { afterEach, describe, expect, it } from 'vitest';
import { useAccountStore } from '../../store/accountStore';
import { savedMessage } from './TopBar';

const meta = (github: boolean) => ({ signIn: { github, dev: false } }) as never;
afterEach(() => useAccountStore.setState({ status: 'loading', meta: null }));

describe('what a save tells the learner', () => {
  it('tells a guest to sign in to keep it, where accounts exist', () => {
    useAccountStore.setState({ status: 'guest', meta: meta(true) });
    expect(savedMessage('browser', false)).toBe('Saved in this browser only. Sign in to keep it on your account.');
  });
  it('says nothing about accounts when there are none (no server)', () => {
    useAccountStore.setState({ status: 'unavailable', meta: null });
    expect(savedMessage('browser', false)).toBe('Saved in this browser');
  });
  it('says where a signed-in save went', () => {
    expect(savedMessage('account', true)).toBe('Saved to your account');
    expect(savedMessage('browser', true)).toBe('Saved in this browser: your account could not be reached');
  });
});
