# Operations

What the fleet runs on, what runs it unattended, what is still open, and the
decisions that shaped it. `README.md` is the map, `docs/lessons.md`
(L-01 …) the reasons. A target's state — its epics, stories, rounds and
verdicts — is never written down here: `./fleet status <repo>` computes it,
and numbers in prose rot (L-11).

## Orient by running things

```bash
cd ~/work/fleet
./fleet status <repo> --bot --all     # every story: landing state, round, computed verdict
bash test/suite.sh                    # the harness's own suite; the count is on its last line
git log --oneline -15
systemctl --user list-units fleet-bot.service 'fleet-queue@*.service' --state=active,activating --no-legend   # idle: prints nothing
systemctl --user list-timers 'fleet-*'
```

## The machine

**VPS:** Ubuntu 24.04, 4 CPU (AMD EPYC Genoa) / 7.9 GB / 154 GB + 16 GB
swap (8 GB until 21 Oct, `vm.swappiness=10`) since the 20 Oct maintenance (2 CPU / 3.8 GB / 60 GB before it; the
units' memory figures date from then). Users `ubuntu`
(admin), `fleet` (the agents and every checkout under `~/work`), `hermes`.

**Disk:** a cargo target's build folders are the large item, 3–4 GB for
each worktree, in `~/.cache/fleet-cargo/<repo>/`; each drain deletes those
whose worktree is gone (L-46). `df -h /` shows what is left; journald
gives up its own history when less than 4 GB is free.

**Installed under `fleet`:** Claude Code (it updates itself), Codex (an npm
global under nvm; `fleet update-agents` updates it weekly), Node under nvm
(the version in `.nvmrc`, which the units carry on `PATH`), flock
(util-linux), jq (the suite only), `gh` and `glab` in `~/.local/bin`. `gh`
is logged in to github.com (the fleet's own PRs); `glab` is not. No Gemini
CLI, no OpenCode, no local models — the RAM rules them out.

**Remotes and keys:** this repo pushes to `github.com/ilge-ustun/coding-fleet`
through a write-enabled deploy key bound to the host alias
`github.com-coding-fleet`. Each target keeps its own deploy key. Deploy keys
push; they cannot open a request — that is what the `gh`/`glab` logins are
for.

**Git identity and attribution:** each repo's `.git/config` `[user]` is
the human's, as each host knows them: `ilge ustun` with the GitHub noreply
address in this repo, `turrandott` with the GitLab noreply address
(`5645500-turrandott@users.noreply.gitlab.com`) in khaita-app. A host
always links its own noreply address to the account. There is no global
gitconfig, and a harness commit with no identity is fatal, so change the
`[user]`, never unset it.
`~/.claude/settings.json` sets `attribution` to
`{"commit": "", "pr": "", "sessionUrl": false}`; `builderArgv` passes the
same with `--settings` to every claude the fleet starts, with
`autoMemoryEnabled: false`, and `--setting-sources project,local`, so none
of them loads the user's settings (case 194). It also passes
`--strict-mcp-config` and no `--mcp-config`, so none of them loads an MCP
server (case 187), `--tools` set to its `--allowedTools`, so it has no
tool it may not use (case 190), and `--effort` (case 193).

**Memory, measured:** an interactive Claude Code session is ~530 MB; a Next
build peaks near 1.4 GB. **Never run a launcher as a child of the session
driving it** — the session's low-memory policy killed one mid-builder.
Detached, always:

```bash
cd ~/work/fleet && setsid nohup bash -c './fleet launch <repo> <id>; echo "exit=$?"' > log 2>&1 < /dev/null &
```

A coordinator on any harness starts no launcher at all: a human promotes,
and the queue timer or `/run` does the rest.

**The test URL.** `fleet test-deploy <repo> <branch>` and `/testdeploy`
serve a branch as the user unit `fleet-test-deploy` on `127.0.0.1:4100`,
and only there: a server that also listens on another address is stopped,
and the deploy dies (29 Oct 2026: khaita's `next start` listened on every
address until its `START_CMD` named `-H 127.0.0.1`).
Caddy publishes it at `https://<ip>.sslip.io` and holds a Let's Encrypt
certificate, which it renews on its own. `<ip>` is the server's public IPv4
address with dashes for dots (`203-0-113-7` for 203.0.113.7); no file here
names the real one (case 189). sslip.io is a public DNS service that
resolves a name to the IP written inside it, so no DNS record of ours is
involved. `.env.fleet` names the URL as `TEST_DEPLOY_URL`. The site has no
password: it is the same app as production, reading the same Firestore.
Stop it when the check is done: `fleet test-deploy <repo> --stop`. When
nothing is deployed, Caddy answers 502.

## Unattended

`systemd/` holds three timer/service pairs and two services, installed
as user units with lingering on (`systemd/README.md`):

- `fleet-queue@<repo>` — `fleet run-queue <repo> --max 5` every 15 minutes,
  one instance per registered repo (so repos drain side by side): reaps
  orphans, runs every `ready` story of the repo lowest id first, merges each
  computed PASS into its epic. A stopped story does not stop the queue; crash resume
  is tested (case 42). `AGENT_TIMEOUT` wraps both agent calls.
- `fleet-bot` — `fleet telegram poll` every minute:
  `/status /status-all /why /promote /answer /merge /revert /run /repo /help`;
  only `TELEGRAM_CHAT_ID` is answered. `/merge` detaches and reports when
  the post-merge baseline ends. Nothing in the notifier can fail a run.
- `fleet-agents-update` — `fleet update-agents` weekly, only while the
  queue is idle: the model aliases mean "the newest this CLI knows", and
  codex never updates itself.
- `fleet-remote-control` — `fleet remote-control`, always: a Claude Code
  Remote Control server in `~/work`, so the coordinator can be reached from
  the app after a reboot. Not part of the pipeline; nothing waits for it.
  It and its per-repo form (`fleet-remote-control@<repo>`) are slowed past
  `MemoryHigh=2500M`, and the kernel ends them before a drain under memory
  pressure (`OOMScoreAdjust=300`): the qr unit peaked at 5.9 GB on 28 Oct.
- `fleet-dashboard` — `fleet dashboard serve`, always: the read-only
  dashboard on `127.0.0.1:4300`, which Caddy publishes with a password. Not
  part of the pipeline; nothing waits for it.

## What needs a human, fleet-wide

- **The test URL's web server, once, as `ubuntu`.** The fleet user has no
  sudo. Install Caddy, open 80 and 443 (Let's Encrypt checks port 80; the
  site is on 443), and hand it the name, the server's address for `<ip>`:

  ```bash
  sudo apt install -y caddy
  printf '<ip>.sslip.io {\n\treverse_proxy 127.0.0.1:4100\n}\n' | sudo tee /etc/caddy/Caddyfile
  sudo ufw allow 80/tcp && sudo ufw allow 443/tcp
  sudo systemctl reload caddy
  ```

  Then `curl -sI https://<ip>.sslip.io` from anywhere should show
  a 502 (nothing deployed yet) with a valid certificate. If it times out, the
  provider's firewall (the Infomaniak manager) may need 80 and 443 opened too.
  sslip.io is not on the Public Suffix List, but Let's Encrypt has raised its
  limit to 250,000 certificates (sslip.io, 27 Sep). If issuance is still
  refused, the same Caddyfile with `<ip>.nip.io`, and that URL in
  `.env.fleet`, is the fallback.

- **The dashboard's Caddy site, once, as `ubuntu`.** A site of its own,
  `fleet.<ip>.sslip.io`, with a password, in front of
  `127.0.0.1:4300` (`systemd/README.md`, "The dashboard"). The test URL's
  site and the song service's routes stay as they are.
- **Log `glab` in** before a GitLab target switches to `MERGE_MODE=pr`:
  `glab auth login --hostname gitlab.com --token` with a project token
  (`api` scope, Developer role), then `MERGE_MODE=pr` and the `PR_CMD` from
  `README.md` in that target's `.fleet/config`, and one `/merge` to see the
  URL come back.
- **The first coordinator trial on Codex.** Before it, from inside the
  session `docs/COORDINATORS.md` gives (`codex -C ~/work/fleet --add-dir
  ~/work …`), check once that it lists the five skills and that `git push`
  and `./fleet write-story` work. Then the protocol on the same page.

What a target needs from a human — epics to land, stories to order,
deploys — belongs to that target, not here.

## Harness gaps still open

- **Pre-commit hooks in the builder session** were the open answer to a
  round lost on a RED baseline. The baseline fix loop (below, 15 Oct) now
  sends a RED back to the builder inside the round; a hook is only worth
  weighing again if fixes keep running out.
- **`.blocked/` fires from real builders now** (khaita 086, 091, 104, 114),
  where L-24 recorded it had never fired. A relaunch after an answer found
  the old question still in the worktree and blocked on it again unless the
  builder deleted it; the launcher now moves it to the round's evidence and
  gives the first build prompt the question with its answer (L-44, case
  161). Open: an answer that changes what an AC demands must still be
  written into the story (`skills/fleet-verdict`, L-43) — nothing checks it.
- **Lanes.** One per repo, and enforced: the launch lock is the lane
  (L-31), and it is per repo, so two repos launch at once — each has its own
  queue unit (`fleet-queue@<repo>`), memory-capped for two concurrent drains
  (`MemoryHigh=3000M`), and a drain that finds less than `LAUNCH_MIN_FREE_MB`
  of memory available launches nothing. The
  trigger for a second, stated in advance: ≥3 stories `ready` for a day and
  peak RSS under 1.2 GB per lane (one lane peaked at 1.8 GB on 25 Sep). A
  second lane *within* a repo needs a second slot in the lock and a claim
  under the fleet lock — two launchers could then pass the status check
  together; not built. Lanes across repos (20 Oct 2026, for a second
  project, a Tauri app): `docs/handoff-parallel-tauri.md` is the brief.
  `fleet test-deploy` stays one slot on the machine, khaita's.
- **`fleet reset` and `fleet status` look only at `wt-<id>`.** `reset
  --force` during a review removes the branch under a live launcher, and
  `RUNNING` misses the review phase. `reset` should take the launch lock.
- **The queue's own merge takes no fleet lock.** The bot holds it around
  `/merge`; the queue's `fleet merge`, after its launch has exited and let
  go of the launch lock, commits the `merged:` record without it.
- **The runner contract.** A target names its runners in `RUNNERS`
  (`vitest`, or `vitest cargo`). Each runner has one adapter, and no other
  file turns a runner's output into a class. `classifier.ts` picks the
  adapter by the selector's form.
  - vitest: `VITEST_CMD` must accept
    `<selector> --reporter json --outputFile <f>` and write vitest's JSON
    shape. The adapter is `ts/src/lib/vitest-json.ts`.
  - cargo: a `.test` line `cargo:<package>[/<target>][::<test path>]` runs
    as `$CARGO_CMD -p <package> [--test <target>|--lib] [<path> -- --exact]`.
    The adapter is `ts/src/lib/libtest.ts`. It reads libtest's plain output
    on stable, because `--format json` is nightly-only. A failed result, or a
    test binary that died before its result, is RED. A compile error, no
    match or only ignored tests is NO_TESTS. A Rust probe lands in
    `CARGO_PROBE_DIR` as its own test target.
  - Open: the vitest adapter reads a test worker that died as GREEN. The
    dead worker's tests are counted, none as failed, and vitest says
    success (L-49). The baseline reads that as RED since 11 Dec; the
    adapter does not. For a mutation it is a false survivor, so a FAIL. For
    a probe it is worse: a probe that kills its worker is not RED, so it
    vetoes nothing. A pre-run that died reads GREEN, so it is not PRE_RED,
    and it stands for its selector at that HEAD (L-39). The cargo adapter
    already reads a test binary that died as RED. The rule is one decision
    in `vitest-json.ts` (its header), with its own cases.
  - Open: vitest is still required, because `VITEST_CMD` is the baseline's
    test step. A target with no JavaScript tests cannot list cargo alone.
    `cargo test` still runs in the baseline only through `BUILD_CMD`.
  - Open: a `cargo:` run compiles the crate's tests. The first run in a fresh
    worktree takes minutes unless `CARGO_CMD` sets a shared
    `CARGO_TARGET_DIR`.
- **E2E_CMD runs in khaita's baselines** since story 062 (cases 152, 153):
  063–071 ran it green, 39–97 s a run on this box. Each run is bounded by
  `E2E_TIMEOUT` (default 900 s) and swept for leftover processes, because
  khaita 062's writer saw a leaked server hang a run (case 154). A builder
  whose instruments are browser tests runs e2e for every TDD check; 072's
  was killed at 1800 s mid-work, so the queue unit gives agents 3600 s.
  Still open: a suite run against the `/testdeploy` URL after a test
  deploy, the live-data smoke, is not built.

- **The journal kept little.** On 26 Oct 2026 the user journal held 20
  hours. Two causes, both removed. The disk was 98% full (L-46), and
  journald keeps 4 GB free, so the journal could not grow. And
  `fleet-remote-control@qr-desktop-scanner` wrote its six-line screen every
  second, 96% of the journal's lines; its stdout now goes nowhere
  (`systemd/README.md`). The drains' status tables are 3%. `fleet events
  --journal` reads only what is left. The queue's lines from 18 Oct to 26
  Oct are saved in each target's `.runs/journal-2026-10.log`, except 23 Oct
  23:14 to 25 Oct 16:12, when no story ran.
- **The event log is machine-local.** `.runs/events.jsonl` is gitignored,
  so another clone of a target has no log. Nothing rotates it; one story
  writes about a hundred lines. `fleet reset` keeps it (it removes
  `.runs/<id>-*` only), so a story's earlier rounds stay in the log after
  their evidence is gone.

## Decided, and why

- **TypeScript, run as is.** Node strips the types as it loads
  `ts/src/**/*.ts`: no build, no `dist/`, nothing stale to deploy. `tsc`
  only type-checks. The human's language, and one toolchain across the
  harness and its web-app targets.
- **The event log never fails a run** (22 Oct 2026, with the event
  design). A line that cannot be written is a warning, once: the log
  records what happened and must not change it, as `notify` must not.
- **The intent lives on the writer's start event, not in the story** (23
  Oct 2026). The story file is the builder's prompt (`{{STORY_TEXT}}`), so
  an intent there would change what every builder reads.
- **What is not yet a story lives in the target's `.fleet/planned.md`** (11
  Dec 2026). gas-whatsapp-flow's next stories and three future epics sat in
  a coordinator's `~/.claude/plans/`: outside git, out of the dashboard's
  sight, lost with the disk. Committed in the target, they survive, and the
  Backlog shows them beside the drafts. Not in `.stories/`: every `.md`
  there but TEMPLATE is a story to `fleet status` and the queue.
- **The reviewer's span ends OK, not with its verdict.** Only
  `lib/verdict.ts` reads the reviewer's line (case 108). The verdict mark
  carries what the reviewer said, as `reviewer`.
- **The MCP server is read-only, on stdio, and declared per project** (7
  Nov 2026). It answers what `fleet status`, `fleet events` and the
  dashboard already answer. A write (promote, answer, merge) stays a command
  with its own checks, so a session cannot do through a tool what its rules
  forbid it at a terminal. stdio needs no port, no token and no unit: the
  session starts the server, and the end of the session ends it. It is
  declared in this repo's `.mcp.json` and, for a target, with `claude mcp
  add --scope local`. It is never in `~/.codex/config.toml`: every reviewer
  (`codex exec`) the fleet starts reads it, and an agent in a round gets only
  what its prompt and its worktree give it.
- **A claude the fleet starts loads no MCP server** (9 Nov 2026). A
  builder-shaped call loaded the account's five claude.ai connectors: eight
  tools and about 1,900 tokens of context a call. When its prompt asked, it
  called one, with no denial, because the allowlist did not restrict (until
  case 190, below). No builder session on record called an `mcp__` tool. So every
  claude gets `--strict-mcp-config` and no `--mcp-config`, which takes away
  nothing a round uses (case 187). The reviewer's codex has no server
  configured (`codex mcp list`).
- **A claude the fleet starts has only the tools it may use** (11 Dec
  2026, for tokens). `--allowedTools` approves tools in advance and hides
  none: a builder had 25 built-in tools, and the user's
  `permissions.defaultMode` (`auto`) decided each call outside the list. In
  15–22 Oct, 15 of 77 builder sessions called one (Monitor 37 times,
  ToolSearch 7, TaskStop 5, Agent 4, Skill 3); in 26 Nov – 11 Dec, 6 of 108
  did (ToolSearch 3, TaskStop 3), against 2,582 calls to the six. The
  definitions of the other nineteen were about 17k tokens of every turn's
  context: 25.2k with `--strict-mcp-config` alone, 7.8k with `--tools` as
  well (one `claude -p` in an empty folder, CLI 2.1.337). A builder's turn
  reads about 95k, so a round reads about a sixth less. So `--tools` names
  the same list as `--allowedTools` (case 190): the writer's five (no
  `Edit`), the builder's and the fallback reviewer's six. Every tool a claude
  has is approved in advance, so the permission mode decides nothing.
- **The dashboard is a read-only service on loopback** (26 Oct 2026, the
  human's choice of two). The other was a static page rebuilt by a timer:
  nothing would listen, but the page would be minutes old, and each phone
  load would carry the whole history. The service builds its data in a
  child, serves GET only, writes nothing, and is last in line for memory
  and CPU; Caddy publishes it with a password, because the stories are the
  targets' own.
- **The dashboard reads the machine in the server, on each request** (28
  Oct 2026). Not in the bundle: one read of `/proc` and the cgroups takes
  about 20 ms, and a figure a minute old says little about memory. A
  process shows by its name, never its command line, which can carry an
  argument the page must not show.
- **The dashboard's latest events are one list for every repo** (29 Oct
  2026). The Overview shows them newest first, from the bundle's events, so
  a past moment shows what had happened by then. A pass shows once, by its
  end; the steps of a round show only on request. The status changes that a
  launch, a merge or a promotion already shows are left out, as in a
  story's log.
- **Zero runtime dependencies.** A call from a systemd timer or a builder's
  session must work whether or not `npm ci` ever ran; the suite proves it on
  every run.
- **The agent CLIs, not the SDKs.** `ts/src/lib/agents.ts` spawns `claude`
  and `codex` from `PATH`. The SDKs were weighed and declined:
  `@anthropic-ai/claude-agent-sdk` runs a CLI it bundles (234 MB) over its
  own protocol and needs three peer packages, `@openai/codex-sdk` pins its
  own codex, both would put `node_modules` in the live checkout and every
  fixture, and the suite's fakes could no longer shadow the real binaries
  (L-14). Switching would first have to show the fakes standing in through
  the SDKs' executable-path options, subscription login working through the
  bundled CLIs, and what `npm ci` in the live checkout costs.
- **A refused agent: pause, and the human chooses.** When the reviewer's
  provider refuses the call, the round is not counted, the story waits at
  `needs_human` with line 3 `UNAVAILABLE`, the queue starts nothing, and
  one message offers `/wait` (hold until the reset, then review this story
  first) or `/fallback` (Claude reviews it). Nothing falls back on its
  own: builder and reviewer on different vendors is the check, and giving
  that up is the human's call, per story (L-32). When Claude refuses the
  builder, a message is all that follows — no retry, no fallback, no hold
  (the human's decision, 25 Sep).
- **A refused status push follows origin; it never rewrites.** When origin's
  integration branch moved without the checkout — an epic landed from the
  phone while a launcher had the tree dirty, so landing could not
  fast-forward it — a status or merge-record push is refused. The fleet then
  merges the upstream in, the way the queue's refresh always has, and pushes
  once more; a checkout with uncommitted changes is not merged into, and a
  conflict is aborted and warned. A rebase was declined: the status commits
  may already be on a phone's view of origin, and pre-run HEAD stays an
  ancestor of every new HEAD (case 43). The drain's refresh pushes what its
  merge left ahead (L-36).
- **One launch per repo: a lock, not a claim.** `fleet launch` holds
  `<target>/.git/fleet-launch.lock` for its whole life; another launch —
  a drain's `--reap` included — says who holds it, exits 75 and touches
  nothing, and the queue leaves the repo to its next drain (L-31). A
  check-and-set claim under the fleet lock was weighed and left out: with
  one launcher per repo nothing else writes a `ready` story's status
  (`/promote` and `/answer` refuse `in_progress`), so it would guard
  against a writer that does not exist. A second lane needs it.
- **`/run` enqueues, never waits.** `QUEUE_START_CMD` defaults to
  `systemctl --user start --no-block fleet-queue@<repo>.service`. A oneshot's
  `start` waits for the whole unit, and the poll's two-minute timeout
  killed it mid-drain with its reply unsent (L-33). A drain already running
  makes the start a no-op; the reply is still true. `/promote` starts one the same way
  after its commit, so a promoted story does not wait for the timer.
- **Re-run only what could have changed (L-39).** khaita 071, one round,
  46 min from pickup to merged: builder 11 min, baseline 5¾, reviewer 10,
  mutations 11½, merge 6½. The merge re-checked the tree the round had just
  checked, the reviewer re-ran the baseline the harness had just run, and
  one full-suite pre-run ran twice. Now: a story merged into an unmoved
  epic reuses its round's GREEN baseline when the tree and the recorded
  commands match (`baseline/commands.json`); a selector's GREEN pre-run is
  made once per round; the reviewer is given the baseline (`{{BASELINE}}`)
  and runs only what its judgment needs. What stays: fresh worktrees and
  installs (L-01, L-09) and one thing at a time on a 2-CPU, 3.8 GiB box
  (L-37). The builder's own baseline runs, kept here for 025's
  `next build`-only failure, went on 15 Oct (the next entry).
- **A RED baseline goes back to the builder, inside the round (15 Oct).**
  Measured on khaita 089–096: a round took 45–60 min — builder 25–40 (only
  4–13 of it model time), baseline ~11½, mutations 5–14, reviewer ~2. The
  rules told the builder to run the whole baseline before it finished, so in
  most rounds 10–22 of its minutes were the very commands the harness ran
  again straight after, on a clean tree; and in 44 rounds since khaita 062
  the harness's baseline was never once RED. The human approved replacing
  the duplicate with a loop in the harness. Now the builder runs only the
  tests it wrote or changed and a spec or two its change could break; when
  the harness's baseline is RED after a builder call, the launcher resumes
  that builder's own session (`claude -p --resume <session_id>`) with
  `prompts/baseline-fix.md` — which runs were RED, their commands and the
  last 150 lines of each log — before scope, reviewer or mutations, and runs
  the baseline again on the head the fix leaves, `BASELINE_FIXES` times at
  most (default 2; 0 is the fleet before the loop). Why a harness loop beats
  the builder's own run: the harness's run is the only one that counts,
  clean tree and fresh install, so the builder's copy proved less and cost
  every round, where the loop costs only in a RED one; the resumed session
  already holds the code and the story, so a fix is minutes, not a new
  round; and the fix comes before the reviewer and the mutations, so a RED
  costs a call and a baseline instead of a whole 45–60 min round. A fix
  that commits nothing ends the loop and the RED fails the round as before.
  The record is the round's evidence — `baseline-red-<n>/` beside
  `baseline/`, `builder-fix-<n>.json`, the fix's words after the builder's
  in `builder.md` — and the log; the Machine block's lines are unchanged,
  its builder and baseline seconds summing every call and every run (case
  155).
- **The builder's tdd- pairs are run once, by the harness (L-42).** The
  builder used to run `fleet check-mutation` over its pairs before handing
  over, and the mutation phase ran them again: the duplicate averaged 67 s a
  round over khaita 097–115 and reached 251–288 s on 113, whose pairs are
  browser specs. Now the launcher runs them right after a GREEN baseline —
  the tdd check — and hands any that is not RED back to the builder's
  session with `prompts/tdd-fix.md`, `TDD_FIXES` times (default 2); the
  mutation phase reuses each class by digest. Measured before the change:
  in 12 of 25 builder sessions since 097 the first check-mutation call was
  not all RED, and every one was fixed by redoing the evidence, never by a
  commit — so a hand-back costs a resumed call and a re-run of the changed
  pairs, not another baseline. The saving is the duplicate less that resumed
  call: about 45 s a round on average, about 4 min on a round of browser
  pairs (case 159).
- **A bot job that outlives the poll is a unit of its own.** `/merge`
  starts its job with `DETACH_CMD` (`systemd-run --user --collect …`). A
  child forked inside the poll was killed with the poll's cgroup, seconds
  after the acknowledgement (L-34).
- **One test slot on the machine, served by Caddy, without Cloudflare.** The
  human chose HTTPS on the VPS itself (27 Sep): Caddy and Let's Encrypt under
  the sslip.io name, with no tunnel and no third party in the path, and no
  password. HTTPS matters here because the app's service worker, offline mode
  and install run only in a secure context. There is one slot because a
  second one needs a second name and port, and a 3.8 GB machine should not
  hold two Next servers beside a story's build. The build takes the target's
  launch lock and waits up to an hour for a running launch. The server is a
  transient unit, gone after a reboot: `/testdeploy` brings it back.
- **The repo is public (10 Dec 2026), and no file names the machine.** The
  docs write `<ip>` for its address, and the tests use the documentation
  ranges (203.0.113.0/24, 2001:db8::/32). Case 189 is red on a file that
  names the machine's public address, or a host built from an IP. The test
  URL was stopped the same day, because it has no password.
- **A story has six acceptance criteria at most** (11 Dec 2026, for
  tokens). The builder's cost of each landed story, by its ACs (219
  stories, 20 Sep – 10 Dec): with opus, 1.1 rounds and $3.6 at three or
  four, 1.5 and $4.89 at five, 2.0 and $6.41 at six, 5.8 and $14.63 at seven
  or more. Those 14 stories (nine of them gas-whatsapp-flow's) were about a
  third of the builders' spend; one took 14 rounds. Sonnet's stories stayed
  under $2 at any size. The writer's prompt asked for narrow stories, and 22
  drafts had seven or more. So `fleet lint-story` refuses a seventh (case
  191), and the writer is told to split. The lint is the writer's and the
  coordinator's check, not the queue's: a human may still promote a wider
  story.
- **Round 1 is the default model's; a story's `model:` builds from round
  2** (11 Dec 2026, for tokens). From the `builder.json` of every round, 20
  Sep – 10 Dec: an opus round cost $2.91 at list price and a sonnet round
  $0.41; round 1 passed 67% of the time on opus (84 stories), 69% on sonnet
  (65). Opus is about 1.7 times sonnet's price a token. Its round 1 took
  about 50 turns at any number of ACs, and 21 of 84 stopped at
  `MAX_TURNS`. Sonnet's took 4 to 16, growing with the ACs. The writer chose
  opus for the harder stories, so the two PASS rates are not of the same
  stories. What sonnet does with an opus story's round 1 is the trial: the
  Machine block records each round's builder, and round 2 is opus's as
  before. Case 192; case 114's haiku is the default's in every round.
- **The fleet names each claude's effort** (11 Dec 2026, the human's
  call). With no `--effort` the CLI sends `medium` unless a setting names
  another, and `~/.claude/settings.json` named `xhigh` for opus
  (`modelSettings`, for the human's own sessions). So every opus builder
  and every writer ran at `xhigh`, and every sonnet round at `medium`
  (read from the request each argv sends, CLI 2.1.337). Thinking was 57%
  of opus's output, 17% of sonnet's; a writer call cost $3.27 (30 calls).
  Now `--effort` is always passed: `BUILDER_EFFORT`, else `high` for opus
  and fable, `medium` for any other model, the level sonnet's 69% round-1
  PASS was measured at. `high` for opus is a step down from `xhigh`, not
  measured yet: the builder's start event records the effort, so the next
  epic shows it (case 193).
- **A claude the fleet starts loads none of its user's settings** (11 Dec
  2026, the human's call). It loaded `~/.claude/settings.json`: the human's
  permission mode (`auto`), effort (`xhigh` for opus, above), skills,
  plugins and their hooks, and the auto memory's instructions, about 840
  tokens of every turn (7,762 → 6,924 with it off). No builder session on
  record wrote a memory. So every claude gets `--setting-sources
  project,local` (the target's own `.claude/settings.json` still loads) and
  `autoMemoryEnabled: false` in its `--settings` (case 194). Checked with
  the CLI before: the subscription login still authenticates, Write, Edit
  and Bash run, a commit has no trailer, and no skill is visible.
- **Each builder call has a $10 cap** (11 Dec 2026, the human's call).
  `MAX_TURNS` bounds a builder's turns, not what they read: one call of
  419 cost $13.99 in 39 turns, the next two $8.56 and $7.84 at the turn
  ceiling, and 99% were under $7.23. So `BUILDER_MAX_BUDGET_USD` (10, `0`
  for none) is passed as `--max-budget-usd`. The CLI checks it after each
  turn, so a call can pass it by a turn. A call it stops is reviewed like
  one `MAX_TURNS` stops, and the builder's end event names the stop. The
  writer and the fallback reviewer have no cap (case 195).
- **The baseline's test step counts vitest's exit status** (11 Dec 2026,
  L-49). vitest exits 1 on an unhandled error, such as a rejection no test
  awaited or a worker that died. Its JSON report leaves that out, and the
  JSON reporter prints nothing about it, so the fleet said GREEN where
  `npx vitest run` fails. Now a status that is not 0 is RED, and `test.log`
  ends with a `[fleet]` line that says so. The report's own rule stays: a
  `VITEST_CMD` that loses the status, such as a pipe without pipefail, still
  cannot hide tests that did not run. On 11 Dec the suites of gas, khaita
  and qr-desktop-scanner exited 0 on develop, so the change turned none of
  them RED (cases 200, 201).
- **A round may run only the related tests; the merge runs the whole
  suite** (24 Dec 2026, the human's ask). Measured on gas-whatsapp-flow:
  `npx vitest run` took about 10 minutes on 4 CPUs, of a round of about 24,
  and was 42% of the machine time of 16 stories. A target may now set
  `ROUND_TEST_CMD`, such as `npx vitest run --changed {{BASE_SHA}}`. The
  test step of a round's baseline runs it in place of `VITEST_CMD`; the
  launcher fills in the story's base commit. Absent or empty, nothing
  changes (case 202).
  - The safety property: nothing reaches an epic or the integration branch
    unless `VITEST_CMD`, the whole suite, was green on the merged tree.
    `merge.ts` never reads the key. A round that ran it does not stand for
    the merge's check (L-39): its Machine line says `test GREEN (related)`
    and its `commands.json` records the command it ran, and either alone
    refuses the reuse (case 203). The key with `MERGE_MODE=pr` is a `die`,
    because the fleet runs no post-merge baseline there (case 205).
  - The price: a story on an epic that has not moved used to pay no suite
    at its merge, since its round's stood for it. With the key it pays one
    whole-suite run there. So a story with one round and one baseline run
    is slower by the related run; the gain is every further baseline run,
    which is each later round and each baseline or tdd fix that commits.
  - No related test is GREEN when the command exits 0: vitest 3.2.7 and
    5.1.0 exit 0 and report zero tests for `run --changed <sha>` when no
    test imports a changed file (probed in a scratch repo). For `VITEST_CMD`
    zero tests stay RED (L-08), and an exit status that is not 0 stays RED
    for both (L-49). Case 204.
  - Unchanged: the selectors of tdd pairs, mutations and probes run with
    `VITEST_CMD`, and `fleet check-mutation` too.
  - The known limit: `vitest --changed` follows imports. In the same probe
    a test that reads a data file through `fs` was not selected when only
    that file changed; the related run was green and the whole suite red.
    The target lists such files in vitest's `forceRerunTriggers`, or the
    merge catches them.
  - Open: when the merge catches it, nothing sends it back to a builder.
    The story is `done` with a computed PASS and reads `awaiting merge`;
    the merge died with `post-merge baseline is red`; the human was told
    it "computed PASS but did not merge"; the queue goes on, and the next
    story of the epic is cut without this one. A human or a coordinator
    reads `.runs/<id>-merge-test.log` and fixes `story/<id>` by hand, then
    runs `fleet merge <repo> <id>` again (case 203b), or uses `fleet
    reset`. A story promoted again from there gets the round-1 prompt with
    no word of the red suite: the review says PASS. A red post-merge
    baseline has always ended so; it needed a moved epic before, and with
    this key any test the related run does not select can cause it. A loop
    that hands the merge's red log to the builder, as the baseline fix loop
    does within a round, is not built.
  - Not verified on a target: the time `--changed` takes on
    gas-whatsapp-flow, and how many of its tests read files through `fs`.
- **The repo moved to `coding-fleet` (10 Dec 2026)**, with `main` only. PR
  numbers #1 to #62 in commit messages and these documents are the first
  repo's, `squadra-fleet`.
- **Commits and PRs name the human only.** No `Co-Authored-By`,
  `Claude-Session`, "Generated with" or model trailer, from the builder, a
  coordinator or an interactive session (the human's decision, 26 Sep). The
  model that built or reviewed a story is recorded in the Machine block and
  the round evidence, where it is read; a coordinator names its own in the
  hand-over message, which is what the Trials table is filled from. History
  from before is left as it is.
- **What stays bash:** `./fleet` itself, `bin/lib.sh`'s `load_repo` (a
  target's `.fleet/config` is sourced bash), the two chores in `bin/`, and
  the suite, which runs every command end to end with fake agents.
