# DISCORD-VISION.md

vision for the ClanSocket discord server. authored interview-style. present-tense final-state.

guides server topology, role model, automation surfaces, bot wiring, and the `csd` verbs needed to operationalize it.

---

## 1. purpose

dev-oriented hybrid hub. combines open-source community + company presence without the social-network surface area. minimalistic and automation-heavy.

core uses:
- **support** — help when something breaks on the platform or someone gets locked out
- **dev guidance** — somewhere devs looking to build on / against ClanSocket can ask + read
- **suggestions** — collected via a forum, not free chat
- **updates** — followed passively. mostly automated: git push notifications (repo activity), automated deployment updates (server lifecycle), release notes
- **ticket system** — formal escalation for issues that need triage
- **contributors recognition** — surface for people who supported via Buy Me a Coffee

posture: dev-first. NOT social. NOT marketing. functional.

---

## 2. audience

three external segments. internal dev/ops coordination is NOT framed as a server-audience — it happens elsewhere or in private channels but isnt what the server is for.

- **ClanSocket end-users** — clan leaders + players using the app/plugin. arrive for help, updates, to file suggestions.
- **developers** — plugin authors, integrators, contributors. arrive for guidance, source-of-truth on apis + architecture, contributor coordination.
- **financial supporters** — buy-me-a-coffee backers. recognition surface, no active-contribution expectation.

---

## 3. top-level categories

four user-facing categories. existing `✈️Deployments` category stays as the internal-ops feed (load-bearing per earlier conversation).

- **Updates / Announcements** — automated feeds. release notes, git activity, deploy notifications, server status. read-only for non-bot accounts.
- **Support** — tickets + help. where users file issues, recover from lockouts, get unstuck.
- **Community** — suggestions forum + structured discussion threads. not free-chat.
- **Contributors** — recognition surface for financial supporters + code contributors. possibly a backers-only channel.

---

## 4. Updates / Announcements — channels

four automated feeds. all read-only for non-bot accounts.

- **release-notes** — version bumps + changelog entries. posted on release.
- **git-activity** — push notifications. scoped to **`clansocket-app`** + **`clansocket-plugin`** only (the two user-facing repos). tooling sub-projects (deploy / errors / asset-ops / etc.) stay out of this feed.
- **deploys** — deploy started / succeeded / failed. includes which service + git sha.
- **status** — uptime alerts, incident notifications, monitoring pings (eg when `ws.clansocket.com` goes down).

---

## 5. Support — channels

three mechanisms. account-recovery and lockouts route through the ticket system, no separate channel.

- **help** — open free-form chat. anyone posts a question, answered by you / mods / community.
- **tickets** — button or slash-command opens a private thread visible only to the requester + support staff. closes on resolution.
- **faq** — read-only curated answers to common issues. answers posted here can be linked instead of re-typed in help.

---

## 6. Community — channels

two channels. NO general-discussion threads (dev-oriented, not social), NO public roadmap channel.

- **suggestions** — forum channel. one thread per idea. tags for status (e.g. planned / shipped / declined).
- **showcase** — channel for clans + users to show off setups, configurations, what they built with ClanSocket.

---

## 7. Contributors — channels

one channel. recognition is delivered as private access, NOT public naming. NO public backer wall, NO public code-contributor wall, NO sponsor/business inquiry channel.

- **backer-lounge** — channel only backers can access. early-access info, direct line, behind-the-scenes notes.

---

## 8. roles

four custom roles plus the implicit `@everyone`, plus managed bot roles. mod hierarchy: owner > mod/support > backer / developer / verified user > `@everyone`.

- **verified user** — granted when someone links a ClanSocket account / clan via the bot. distinguishes confirmed users from drive-by joiners.
- **developer / contributor** — for devs building on or integrating with ClanSocket. auto from GitHub link / merged PR, or self-assigned via reaction role.
- **backer** — granted when someone supports via Buy Me a Coffee. gates access to `#backer-lounge`. colored / hoisted to make recognition visible without a public wall.
- **mod / support staff** — granted manually by owner. can manage tickets, curate FAQ, tag suggestion threads.

---

## 9. onboarding

three-step flow. NO public welcome chat. NO DM orientation (community-server onboarding handles it).

1. **rules-gate** — new joiners see only a rules / welcome channel. clicking a verify button unlocks the rest. filters bots + drive-by joiners.
2. **community-server onboarding** — discord's built-in onboarding flow. new joiners answer a few questions and get steered to relevant channels. requires Community Server enabled.
3. **auto-detect verified users** — users who already logged into ClanSocket with their discord account are detected on join and granted the **verified user** role automatically. skips manual verification for existing users.

---

## 10. bots + integrations

four automation surfaces. internal feeds in `✈️Deployments` stay as-is (verbose, internal-review-grade). public-facing feeds in the Updates category get their OWN webhooks, filtered for user-relevance.

- **GitHub integration** — drives `#git-activity`. scoped to `clansocket-app` + `clansocket-plugin` repos. either GitHub's built-in app or a custom webhook.
- **Ticket bot** — drives `#tickets`. user clicks a button, bot opens a private thread visible only to requester + mod/support.
- **Deploy webhook (public)** — drives `#deploys`. separate from the internal deploy webhook posting to `✈️Deployments`. public webhook strips internal-review noise; emits only user-facing facts (what service, success/fail, version).
- **Status / monitoring webhook (public)** — drives `#status`. uptime alerts + incident notifications. separate from internal monitoring streams.

dual-track invariant: every automation that already posts internally keeps its existing internal channel. user-facing equivalents are NEW webhooks with their own filtering, not reuses of the internal ones.

---

## 11. anti-goals

what this server explicitly is NOT. drift toward any of these is a failure.

- **NOT a social hangout** — no idle off-topic chat, no memes channel, no random shitposting. every channel has a function.
- **NOT a marketing funnel** — no growth-hacking, no daily engagement posts, no fake hype, no community-grind for member-count.
- **NOT a game-clan server** — even though ClanSocket is OSRS clan tooling, the SERVER is not a clan. not for playing together, no in-game coordination.
- **NOT a free-for-all support sink** — support gated through tickets / faq / verified-user role. not "DM the team anytime about anything".
- **NOT corporate-strict** — tension counterweight: minimalist and functional, but NOT cold / bureaucratic / formal-business voice. dev-pragmatic warmth.

---

## 12. rules-gate content

four sections in the rules / welcome channel new joiners see before clicking verify.

1. **server purpose** — 1-2 lines. plain statement so joiners self-select.
2. **conduct rules** — short list. respect, no spam, no harassment. enforced by mods + automod where relevant.
3. **verify instructions** — how to get the verified-user role. notes that it's automatic if discord account is already linked to ClanSocket via login.
4. **where-to-go map** — quick channel index: help → `#tickets`, ideas → `#suggestions`, news → `#release-notes`, etc.

---

## 13. visual identity

four visual surfaces in scope. specific text / images TBD; this section lists what gets set.

- **server description** — 1-2 line invite-preview text. set via guild settings.
- **server icon** — circular logo avatar. matches ClanSocket brand.
- **server banner** — wide top-of-server image. requires boost lvl 2+.
- **invite splash** — invite-landing background. requires boost lvl 1+.

vanity URL not yet specified; would require boost lvl 3.

---

## 14. naming conventions

four conventions for consistent visual + semantic scannability.

- **channels**: emoji prefix + lowercase kebab-case slug. examples: `🚀release-notes`, `🎫tickets`, `💬suggestions`, `🌟backer-lounge`. matches existing `🌐nginx` / `🔌clansocket-com` / `📧one-offs` pattern.
- **categories**: emoji prefix + Title Case. matches existing `✈️Deployments` pattern. examples: `📢Updates`, `🛟Support`, `🌐Community`, `❤️Contributors`.
- **roles**: TitleCase, no slugs. `Verified User`, `Developer`, `Backer`, `Mod`. colored / hoisted by tier (Mod > Backer > Developer > Verified User > `@everyone`).
- **bots**: keep existing managed names as-is. bridge bot is `ClanSocket.com`.

---

## 15. discovery + growth

three growth channels. NO Discord server-discovery directory listing (server is functional, not marketing — viral discovery would attract drive-by traffic that doesnt match the audience).

- **in-product link** — invite link surfaced in the ClanSocket app/plugin UI (settings, help button, footer). expected primary source.
- **public references** — website / docs / GitHub README links. for devs arriving via the open-source surface.
- **word-of-mouth** — direct invite-link shares. growth gated by intentional handoffs.

Community Server feature stays enabled (required for the onboarding flow from §9) but opt-out of the Discovery directory.

---

## 16. moderation

manual-only posture. low volume expected; no automod rules configured.

- mods + owner take action via Discord's built-in tools (or via `csd` member verbs once they ship).
- Discord's native audit log + mod view is the accountability surface — NO separate mod-log channel needed.
- escalation path: warn (DM) → timeout (1h–7d) → kick → ban. unwritten until volume justifies codifying.
- automod (spam thresholds, keyword filters) intentionally NOT configured. revisit if drive-by spam becomes a real problem.

---

## 17. deferred (intentionally not in vision scope)

operational mechanics deferred to implementation-time decisions. listed here so future sessions know these are open, not forgotten.

- **suggestions-forum tag taxonomy + lifecycle** — open/planned/shipped/declined or similar. decided when the forum channel is wired.
- **success metrics / 6-month signal** — not formalized. judged qualitatively (low noise, fast ticket close, visible suggestion movement).
- **voice + tone of automated bot messages** — defaults to terse + dev-pragmatic per anti-goal §11. specific copy decided per-message when wiring each integration.
- **moderation escalation specifics** — manual posture (§16), unwritten until volume justifies codifying.
- **vanity URL** — visual-identity §13 lists boost-gated surfaces; the vanity slug itself is not chosen.
- **specific server-description text, icon file, banner image, splash image** — §13 lists which surfaces are in scope; concrete assets supplied at apply time.

---

## 18. next actions (implementation handoff)

vision is the input to the topology + role buildout. the `csd` bridge (see project `REFERENCE.md`) is the tool that operationalizes it.

build order is structural:
1. category creates (UPDATES, SUPPORT, COMMUNITY, CONTRIBUTORS) — needs `category:create` verb
2. channels inside each per §4–§7 — needs `channel:create` + parent assignment
3. roles per §8 — needs `role:create` + perm-by-name input
4. permission overwrites per role × channel — needs `channel:permission:set`
5. rules-gate channel + verify button — needs `channel:create` + `message:send` with components
6. community-server enablement (manual / one-time discord setting, not via API)
7. onboarding flow config — needs `guild:onboarding` set
8. github / ticket / deploy / status integrations wired per §10
9. visual identity assets (description / icon / banner / splash) applied per §13
10. cleanup pass: remove existing scaffold (`Debug` category, `help` category, `updates` channel, `test` role). load-bearing — DO NOT TOUCH: `✈️Deployments` category + its children (`🌐nginx`, `🔌clansocket-com`, `📧one-offs`), and the `claudit` channel.

each step is one csd verb invocation (or a small composition). every applied verb goes through the dry-run / journal / audit / undo machinery defined in the bridge's `REFERENCE.md`.

