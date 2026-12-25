# Private problems

The first 36 problems are **open**: their whole spec (hidden tests, reference
solution, hints) is in this public repo and in the web bundle. Anyone who
reads the source can see the hidden tests, so they are practice, not exams.

Every problem written from now on is **private**: its full spec lives in a
separate private GitHub repo, `networky-content`, and only the server ever
has it. The web app gets a *public half* and nothing more.

## What the learner's browser gets, and what it never gets

| | Public half (browser) | Server only |
| --- | --- | --- |
| Statement, requirement texts, difficulty, topic | yes | yes |
| Start network | yes (for the attempt's seed) | yes |
| Shown tests | yes, in full | yes |
| Hidden tests | a stub each: `hidden-1`, its requirement, its points | the check and its parameters, the real id |
| Hints | after unlocking each one, from the server (it records the unlock first) | yes |
| Written solution and reference network | after solving or 3 failed submits, from the server | yes |
| Predict explanations | after answering, from the server | yes |
| The randomizer (`params`) | never: the server fills the variant in | yes |
| Wrong solutions | never | yes (tests only) |

A Submit report names a failed hidden test only as "Hidden test" with its
requirement, never its check, so a learner can't map the hidden tests by
failing on purpose. The format is `src/problems/publicHalf.ts`; the
conversion is checked against every open problem and every pack problem
(`src/problems/privatePack.ts`): if a hint, the solution, an explanation, a
hidden test's id or check, or the reference network ever ended up in the
public half, the tests fail.

Why the learner can't cheat, step by step:

1. **Read the tests:** the hidden ones are not in the page, the bundle or any
   API answer. `scripts/check-bundle.mjs` fails the build if the pack's marker
   ever reaches the web bundle.
2. **Claim a score:** the browser never sends a score. Submit sends the
   network; the server grades it with the full spec and stores its own
   verdict (docs/judge.md).
3. **Pick an easy variant:** the server draws the seed; the browser is handed
   the variant, it can't ask for another one.
4. **Grade locally:** Run grades only the shown tests in the browser. For a
   private problem, Submit, hints, answers and the solution always go to the
   server; a guest is asked to sign in.

Private problems appear only where accounts exist (a server with sign-in):
without one there is nothing past Run a learner could do with them. They are
listed after the open problems on the Problems page, count toward XP,
profiles and the leaderboard like any other, and are not prerendered for
search engines (their pages need the server).

## API

| Method and path | Who | What |
| --- | --- | --- |
| `GET /problems/private` | anyone | `{ problems: [summary] }`: slug, version, title, topic, difficulty, type, randomized. Cached 60 s. |
| `GET /problems/:slug/public` | anyone | `{ problem }`: the public half. Randomized problems show a fixed preview seed (1). Open slugs are a 404. Cached 60 s. |
| `GET /problems/:slug/attempt`, `POST /problems/:slug/attempts` | user | as before, plus `problem`: the public half of this attempt's own seed |

Unit practice and unit tests (`server/routes/quiz.ts`, MCQs from the pack's
`QUIZ_BANKS`):

| Method and path | Who | What |
| --- | --- | --- |
| `GET /units` | anyone | the six units, how many MCQs each has, set sizes and test minutes. Cached 60 s. |
| `POST /units/:unit/sets` `{ mode }` | user | start `practice` or `test`; questions without answers. 30 sets a day; one running test per unit (409 `test_running`). |
| `GET /quiz-sets/:id` | owner | the set as it stands (resume after a reload) |
| `POST /quiz-sets/:id/answers/:index` `{ answer }` | owner | practice: verdict and explanation, first answer stands. Test: saved, no verdict, refused after the deadline (+30 s). |
| `POST /quiz-sets/:id/finish` | owner | score everything (unanswered = wrong), once; verdicts for all. The unit's first test (`counted`) earns 2 XP per right answer, once. |
| `GET /me/units` | user | practice accuracy, the record (first test), last 5 tests, unfinished sets; finishes tests whose time ran out |

## Setting up the private repo (once, free)

GitHub private repos and Actions minutes for them are free on a personal
account. Nothing here costs money.

1. **Create the repo.** On GitHub: New repository, name `networky-content`,
   **Private**, no README. Owner: the same account that owns `networky`.
2. **Put it in this folder**, where the build and the tests look for it.
   `.private-content/` is in `.gitignore`, so it can never be committed into
   the public repo by accident.
   - If `~/Networky/.private-content/` already exists (it holds the first
     real problems and the MCQ banks), make it the repo's first commit:
     ```sh
     cd ~/Networky/.private-content
     git init -b main
     git add -A && git commit -m "Start the content pack"
     git remote add origin https://github.com/<owner>/networky-content.git
     git push -u origin main
     ```
   - Starting from nothing instead:
     ```sh
     cd ~/Networky
     git clone https://github.com/<owner>/networky-content.git .private-content
     cp -R content-template/. .private-content/
     cd .private-content && git add -A && git commit -m "Start the content pack" && git push
     ```
3. **Check it.** From `~/Networky`: `npm run test:private`. It runs the
   pack's own tests (every problem valid, start not solved, reference 100%,
   each wrong solution caught, public half leaks nothing) and every server
   test with the pack swapped in.
4. **Give CI read access.** GitHub, Settings, Developer settings,
   Fine-grained personal access tokens, Generate new token:
   - Repository access: only `networky-content`
   - Permissions: Contents, **Read-only** (nothing else)
   - Expiration: a year; put a reminder in your calendar to renew it.
5. **Store it in the networky repo.** Settings, Environments, `production`
   (and `preview`, if previews should have the private problems too):
   - secret `CONTENT_TOKEN` = the token
   - variable `CONTENT_REPO` = `<owner>/networky-content`

   Environment secrets only reach the deploy job of `main` (and of branches
   in this repo, for `preview`); pull requests from forks never see them.

From then on every deploy checks out the pack, runs `npm run test:private`,
rebuilds the API with it, checks that the pack is in the API and not in the
web bundle, and deploys. `/api/v1/meta` shows which pack is live
(`contentPack`). Without the secret and variable, the site deploys with the
open problems only and the run says so.

Why the server build happens in the deploy job and not in the check job: a
build artifact of a public repo can be downloaded by anyone who can read the
repo, so an artifact holding the pack would publish it.

## Writing a private problem

Exactly like an open one (docs/problems.md), in `.private-content/problems/`,
listed in `.private-content/server.ts`. Then:

- `npm run test:private` must pass.
- Never use a slug an open problem has (the tests refuse it, and the server
  ignores such a problem).
- Bump the problem's `version` when its tests change, and `CONTENT_PACK`'s
  version on every release.
- Commit and push in `.private-content/` (its own repo), never in `~/Networky`.

`content-template/` is the starting point. Its sample problem
(`sample-second-lan`) and sample MCQs are public by definition, since they
are in this repo: delete them from the pack once real content is there.

## Writing MCQs

One file per unit in `.private-content/quiz/`, collected in `QUIZ_BANKS`
(the pack must export it, even empty: the server build imports it). An item
is `{ id, unit, prompt, choices, answer, explanation, pool? }`
(`src/quiz/types.ts`). `pool: 'test'` makes it test-only; leaving it out
means practice-only. The pack keeps them apart: `unitN.ts` is practice,
`testsN.ts` is test-only, and `bankShortfalls` (also run by
`npm run test:private`) requires at least 8 practice and 12 test MCQs per
unit. Never move a question from practice to test: learners have already
seen its answer.
`checkQuizBank` (run by `npm run test:private`) refuses:

- a reused id or prompt; never reuse an id for a different question, saved
  sets name questions by id;
- options that point at other options ("all of the above", "both A and B")
  or an explanation that names an option by letter: every set shuffles the
  options, so letters mean nothing;
- a right option more than twice as long as every other one, the classic
  giveaway of a hand-written MCQ.

Write the explanation for the learner who got it wrong: why the right
answer is right, and what the tempting wrong one confuses.

## Local development

`npm run dev` serves the open problems only. To try private problems
locally, the dev server would need the pack too; today the quickest way is
`npm run test:private` for correctness and a `wrangler pages dev` of a build
made with `NETWORKY_PRIVATE_CONTENT=.private-content` (docs/server-setup.md).
