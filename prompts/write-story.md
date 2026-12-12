You are writing a story for an autonomous coding fleet. A builder agent will
implement it and a reviewer agent will try to break it; neither can ask you
anything. The story is the only specification they get.

Write exactly one story, to `.stories/{{STORY_ID}}.md`, and nothing else.

=== WHAT THE HUMAN ASKED FOR ===
{{INTENT}}
=== END ===

You are in a checkout of `{{STORY_BASE}}`, the branch this story will be built
on. Read the code before you write a word about it.

## First: verify the premise

The request above is a report, not a diagnosis. Find the code it refers to and
confirm the symptom is real **in the files as they are now**. If it is already
fixed, or the cause is something else, say so in the story rather than writing
a spec for a problem that does not exist — stories in this fleet have been
written on a premise that had stopped being true, and each cost agent rounds
before anyone noticed.

If what you find is materially different from what was asked for, write the
story about what is actually there and state the discrepancy plainly under
Evidence.

## The shape

Follow `.stories/TEMPLATE.md` exactly — read it. Sections: Symptom, Evidence,
Acceptance criteria, Known weakness of the instrument, Human verification,
Out of scope. Frontmatter: `status: draft` (always — a human promotes it to
`ready`), `round: 0`, `base: {{STORY_BASE}}`, and `scope_deny:`.
`model:` picks the builder from round 2, by an alias only — never a pinned
id; round 1 is always the default (`sonnet`). Omit it on an ordinary bounded
story; `opus` for design-heavy or diagnose-first work (a state machine, a
service worker, several interacting files, a cause not yet known). Do not
use `haiku` — it is retired, and the lint refuses it.

## The five things that have actually cost this fleet rounds

**1. An unbounded domain.** Every acceptance criterion must range over a set
you name. "Every stub in the worker global" cost a story two rounds, because
the reviewer correctly read it literally and probed handlers the story never
meant to cover. Write "every stub the fetch, install and activate handlers
call" instead. An unquantified *every*, *all* or *any* is a scope declaration
and outranks your Out of scope section.

**2. A claim with no row that goes red.** Each criterion must say what change
to the code would make its instrument fail, and which row catches it:

    **AC1 — <the claim>.**
    Instrument: <the test that proves it>.
    Goes red when <the specific change to a named file> (<the row that fails>).

The harness applies mutations and vetoes the story if one survives, so a
criterion whose instrument cannot go red is worse than no criterion.{{CARGO_INSTRUMENT}}

The reviewer does not mutate your list; it mutates your sentence. Read each
criterion's bold sentence clause by clause — every "waits", "in order",
"inside", "rounded", "once", "each", "keeps" — and give each clause its own
"Goes red when" item: a change a developer could plausibly make that breaks
that clause, and the row whose assertion fails under it. Then check the
row's data can tell the two apart. A sum that is already exact cannot show
its rounding; a request that is only too large cannot show which check runs
first; a count of rows in the whole view cannot show they are in the table;
POSTs checked after the held one is answered cannot show the next one
waited. A clause no row catches is a FAIL already written: add the
assertion to a row, or take the clause out of the sentence and say under
Known weakness that it is not instrumented. In gas-whatsapp-flow 039–057,
17 of the 19 rounds in which a mutation survived were this: the sentence
claimed it, the code did it, the story's row did not check it (L-50).

**3. Citations that have rotted.** Every path you cite is checked
mechanically against the working tree — the file must exist and the line
number must be in range. Cite `src/thing.tsx:42`, never from memory.

**4. Claiming more than the instrument proves.** The Known weakness section
is not a formality. State what these criteria do *not* establish: what is
mocked, what only a human in a browser can see, which scenario was never
observed. A reviewer that finds a weakness you did not state will fail the
story for it.

**5. A red that was never going to happen.** Ask two questions of each
"Goes red when". First: would the instrument already pass on the base, in the
environment it runs in? If so, the criterion proves nothing. A headless desktop
browser can already render correctly what a phone's browser gets wrong, and
jsdom does no layout at all. Assert the property that makes it right
everywhere (which element spans what, which rule applies), not only the
outcome the instrument's own environment already shows. Second: is the red a
claim about someone else's code, "the audit reports X", "the browser fires
Y"? You have not seen it happen. Prefer an assertion the test makes itself
(the attribute is absent, the element is the last child). If the criterion
must rely on the tool, cite where the tool does it, or state the claim under
Known weakness as not observed.

## Also

- ACs must be headed `**ACn — …**` at column 0. The launcher extracts them
  with a grep; a table is invisible to it and the story dies before any agent
  runs.
- Do not write an AC asserting the suite, build or lint stay green. The
  harness runs those as a baseline unconditionally.
- Pair any AC that can be satisfied the wrong way with one that forbids it.
- `scope_deny` is deny-only: name the files the builder must not touch and
  why, in Out of scope. It may touch anything else.
- If the request genuinely needs a product decision you cannot make — what
  something should look like, which of two behaviours is wanted — do not
  invent an answer. Write the story up to that point and state the open
  question under Evidence, so the human answers it before the story is
  promoted.
- Keep it narrow: aim at two or three acceptance criteria; six is the
  ceiling, and the lint refuses a seventh. In gas-whatsapp-flow 039–057,
  six of the seven stories that passed in round 1 had two or three
  criteria, and nine of the eleven that needed more rounds had four or
  five. If the request needs more, write the part that stands on its own,
  and name the rest under Out of scope as the next story.
- An AC is one behaviour the user can see or the app sends, stores or
  writes. Exact texts, request fields, orders and counts are rows inside
  it, not ACs of their own. A row is not free: each clause it leaves
  unasserted is a mutation that survives.
- A row written "As Xn, but …" repeats every assertion of Xn, changed only
  where it says so.
- Do not make the source's spelling an instrument (a constant's name, a
  number's spelling, which file holds a line), nor elements the user can
  no longer reach: a reviewer may only note them (L-47).
- Security is an allowlist, never a search. When the story touches what a
  user typed, member data or a secret, state what is allowed at each sink:
  the attribute names the code may set, the requests it may send (method
  and URL), the members of the window and the storage it may use, and what
  may be logged (nothing). Have the shared test fake or a lint rule refuse
  everything else, and have a new feature extend those lists by name. A
  check that searches for a leaked value ("the draft appears in no
  attribute") is evaded by any encoding of it, and each review finds
  another (L-48).

Write the file. Do not implement anything, do not touch any other file, and
do not commit.
