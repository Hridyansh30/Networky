// Every problem in this pack clears the same bar as the public catalog, and
// its public half gives nothing away. Run from the networky folder:
//   npm run test:private      (this pack, at .private-content)
//   npm test                  (the template copy in content-template/)
import { describe, expect, it } from 'vitest';
import { checkPrivatePack } from '../src/problems/privatePack';
import { checkQuizBank } from '../src/quiz';
import { CONTENT_PACK, PRIVATE_PROBLEMS, QUIZ_BANKS } from './server';

describe(`private content pack ${CONTENT_PACK}`, () => {
  it('names itself so the server can report it', () => {
    expect(CONTENT_PACK).toMatch(/^networky-private-content:\d+\.\d+\.\d+$/);
  });

  it.each(PRIVATE_PROBLEMS.map((p) => [p.slug, p] as const))('%s is valid, solvable, and keeps its secrets', (_, p) => {
    expect(checkPrivatePack([p])).toEqual([]);
  });

  it('has unique slugs that no open problem uses', () => {
    expect(checkPrivatePack(PRIVATE_PROBLEMS, { only: 'slugs' })).toEqual([]);
  });

  it('has MCQ banks that are well formed and fair once shuffled', () => {
    expect(checkQuizBank(QUIZ_BANKS)).toEqual([]);
  });
});
