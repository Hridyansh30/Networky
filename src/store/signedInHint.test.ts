// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetAccountStore, useAccountStore } from './accountStore';
import { SIGNED_IN_HINT, syncSignedInHint } from './signedInHint';

afterEach(() => {
  localStorage.clear();
  resetAccountStore();
  vi.restoreAllMocks();
});

describe('signed-in hint for the front door', () => {
  it('is set while signed in and cleared as a guest', () => {
    syncSignedInHint('signed-in');
    expect(localStorage.getItem(SIGNED_IN_HINT)).toBe('1');
    syncSignedInHint('loading');
    syncSignedInHint('unavailable');
    expect(localStorage.getItem(SIGNED_IN_HINT)).toBe('1');
    syncSignedInHint('guest');
    expect(localStorage.getItem(SIGNED_IN_HINT)).toBeNull();
  });

  it('follows the account status', () => {
    useAccountStore.setState({ status: 'signed-in' });
    expect(localStorage.getItem(SIGNED_IN_HINT)).toBe('1');
    useAccountStore.setState({ status: 'guest' });
    expect(localStorage.getItem(SIGNED_IN_HINT)).toBeNull();
  });

  it('uses the key that public/gate.js reads', () => {
    const gate = readFileSync(resolve(__dirname, '../../public/gate.js'), 'utf8');
    expect(gate).toContain(`'${SIGNED_IN_HINT}'`);
  });
});

describe('sign-in return path', () => {
  const returnOf = (pathname: string, search = '') => {
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, pathname, search, assign } as Location);
    useAccountStore.getState().signIn();
    return decodeURIComponent(new URL(assign.mock.calls[0][0] as string, 'http://x').searchParams.get('return') ?? '');
  };

  it('comes back to the page it started from', () => {
    expect(returnOf('/problems/first-ping')).toBe('/problems/first-ping');
    expect(returnOf('/drills/mac-table', '?level=2')).toBe('/drills/mac-table?level=2');
  });

  it('comes back to the problems from the bare address, never to the front door', () => {
    expect(returnOf('/')).toBe('/problems');
  });
});
