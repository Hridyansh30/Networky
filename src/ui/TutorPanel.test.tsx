// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAccountStore, useAccountStore } from '../store/accountStore';
import { useProblemStore } from '../store/problemStore';
import { TutorPanel, useTutorAvailable } from './TutorPanel';

const meta = { engineVersion: 'x', problemCount: 36, ready: true, signIn: { github: true, dev: false } };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))));

let sent: { path: string; body: any }[] = [];
function server(answer: (n: number) => Response) {
  sent = [];
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input), 'http://x').pathname.replace('/api/v1', '');
    if (path === '/me/tutor') return Promise.resolve(json(200, { enabled: true, perDay: 5, left: 5 }));
    sent.push({ path, body: init?.body ? JSON.parse(String(init.body)) : null });
    return Promise.resolve(answer(sent.length));
  });
}

beforeEach(() => {
  resetAccountStore();
  useProblemStore.setState({ remote: true, attemptId: 'a'.repeat(32) });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useProblemStore.setState({ remote: false, attemptId: null });
});

describe('Tutor tab', () => {
  it('is offered only when the server has it on, you are signed in, and not on predict problems', () => {
    useAccountStore.setState({ meta, status: 'signed-in' });
    expect(renderHook(() => useTutorAvailable(false)).result.current).toBe(false);
    useAccountStore.setState({ meta: { ...meta, tutor: true }, status: 'guest' });
    expect(renderHook(() => useTutorAvailable(false)).result.current).toBe(false);
    useAccountStore.setState({ status: 'signed-in' });
    expect(renderHook(() => useTutorAvailable(false)).result.current).toBe(true);
    expect(renderHook(() => useTutorAvailable(true)).result.current).toBe(false);
    useProblemStore.setState({ remote: false });
    expect(renderHook(() => useTutorAvailable(false)).result.current).toBe(false);
  });

  it('sends the question with the current network and shows the answer', async () => {
    server(() => json(200, { answer: 'Look at the gateway on PC1.', left: 4 }));
    render(<TutorPanel />);
    await settle();
    expect(screen.getByText(/5 of 5 questions left/)).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Why no ping?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    await settle();
    expect(sent[0].path).toBe(`/attempts/${'a'.repeat(32)}/tutor`);
    expect(sent[0].body.question).toBe('Why no ping?');
    expect(typeof sent[0].body.network).toBe('string');
    expect(screen.getByText('Look at the gateway on PC1.')).toBeTruthy();
    expect(screen.getByText(/4 of 5 questions left/)).toBeTruthy();
  });

  it('shows the daily limit and stops asking', async () => {
    server(() => json(429, { error: 'tutor_limit', message: 'You have used your 5 tutor questions for today.' }));
    render(<TutorPanel />);
    await settle();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'One more?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    await settle();
    expect(screen.getByRole('alert').textContent).toMatch(/used your 5 tutor questions/);
    expect((screen.getByRole('button', { name: 'Ask' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
