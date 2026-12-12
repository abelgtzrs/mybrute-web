# Classic Mode: decisions (2026-12-07)

## Summary

- **No level cap.** Each rank has an entry gate instead (the bottom of its NPC range). Once reached, the gate stays open for the rest of that rank, even after a rewind.
- **24 ranks with growing divisions.** 3 divisions at the low ranks up to 10 at the high ranks. Brutal Legend (rank 11) starts at level 100, rank 23 at level 200. Brackets double every two divisions, up to 128 below rank 23.
- **Rank 23 is an endless ladder.** Every 10 titles is a permanent legend tier. NPC levels are fixed per tier (200–230 at tier 0, +10 per tier).
- **Slower curve after level 30.** The target climb is 20–24 months for a solid build. Simulations put Mythic and God builds at 13–17 months and elite-rule builds at 23–29.
- **The time capsule replaces the original level reset with a choice.** Charges come from rank-ups and legend tiers. Rewinds cost no refund and are earned back at double XP, with an undo until the daily reset.
- **New this session:** a weekly battle tower per rank, monthly Hall of Fame tabs, a refilling training list with an elite cap switch, and a fully specified home screen and feed.

## Progression

### XP curve

- XP to the next level from display level L: **L × 2** up to level 30, then **60 + one more XP for every 2 levels past 30**.
- XP always turns into levels. There is no cap and no banking.

| Level | XP to next level | Total XP to reach it |
|---|---|---|
| 10 | 20 | 90 |
| 30 | 60 | 870 |
| 50 | 70 | 2,160 |
| 100 | 95 | 6,260 |
| 150 | 120 | 11,610 |
| 200 | 145 | 18,210 |
| 250 | 170 | 26,060 |

### Rank table

- The NPC range starts where the previous rank's range ends. The bottom of each range is the rank's entry gate.
- One tournament win = one division. Winning the rank's last division ranks the brute up.
- "Months" = when an active player (30 XP a day) and a lighter player (23 XP a day) reach the top of the rank's NPC range. That is roughly when the brute ranks up.

| Rank | Name | NPC levels | Divisions | Bracket at last division | Months at 30 XP/day | Months at 23 XP/day |
|---|---|---|---|---|---|---|
| 0 | Padawan | 10–15 | 3 | 32 | 0.2 | 0.3 |
| 1 | Finger Flicker | 15–24 | 3 | 32 | 0.6 | 0.8 |
| 2 | Plaster Puller | 24–32 | 3 | 32 | 1.1 | 1.4 |
| 3 | Cheeky Slapper | 32–40 | 3 | 32 | 1.6 | 2.1 |
| 4 | Fist of Steel | 40–49 | 4 | 32 | 2.3 | 3.0 |
| 5 | Blazing Avenger | 49–58 | 4 | 32 | 3.0 | 3.9 |
| 6 | Furious Soul | 58–66 | 5 | 64 | 3.7 | 4.8 |
| 7 | Haemogoblin | 66–74 | 5 | 64 | 4.4 | 5.7 |
| 8 | Sword Swallower | 74–83 | 6 | 64 | 5.2 | 6.8 |
| 9 | Satan's Bicep | 83–92 | 6 | 64 | 6.1 | 7.9 |
| 10 | Chaos Dentist | 92–100 | 7 | 128 | 6.9 | 9.0 |
| 11 | Brutal Legend | 100–108 | 7 | 128 | 7.7 | 10.1 |
| 12 | Rank 13 (placeholder) | 108–117 | 7 | 128 | 8.7 | 11.4 |
| 13 | Rank 14 (placeholder) | 117–125 | 8 | 128 | 9.6 | 12.6 |
| 14 | Rank 15 (placeholder) | 125–133 | 8 | 128 | 10.6 | 13.8 |
| 15 | Rank 16 (placeholder) | 133–142 | 8 | 128 | 11.7 | 15.3 |
| 16 | Rank 17 (placeholder) | 142–150 | 9 | 128 | 12.7 | 16.6 |
| 17 | Rank 18 (placeholder) | 150–158 | 9 | 128 | 13.8 | 18.0 |
| 18 | Rank 19 (placeholder) | 158–167 | 9 | 128 | 15.0 | 19.6 |
| 19 | Rank 20 (placeholder) | 167–175 | 10 | 128 | 16.2 | 21.1 |
| 20 | Rank 21 (placeholder) | 175–183 | 10 | 128 | 17.4 | 22.6 |
| 21 | Rank 22 (placeholder) | 183–192 | 10 | 128 | 18.7 | 24.4 |
| 22 | Rank 23 (placeholder) | 192–200 | 10 | 128 | 20.0 | 26.0 |
| 23 | Legend tiers | 200–230 at tier 0, +10 per tier | 10 titles per tier | 16 → 256 per tier | from 20.0 | from 26.0 |

That is 154 divisions before rank 23. Names, icons and arenas for ranks 12–23 are placeholders. Swapping them is a file change.

### Divisions and brackets

- The bracket starts at 16 and doubles every two divisions: divisions 1–2 → 16, 3–4 → 32, 5–6 → 64, 7 and up → 128.
- Wins needed for a title: 4, 5, 6 and 7 for those bracket sizes.
- Rank 23: the bracket restarts at 16 with each new tier and grows up to 256. Titles keep counting forever.

### Entry gate (replaces caps)

- No level cap at any rank.
- A rank's tournaments need the bottom of its NPC range. Once reached, the gate stays open for the rest of that rank, even after a rewind.
- The next rank's gate must be reached again with the brute's current level, whatever its peak.
- Below level 10, a brute can't enter tournaments; below level 5, it can't fight the boss. The gate exemption doesn't override either.
- Rank 23 has a single gate at level 200, checked once on arrival. Tiers have no gates.

### Legend tiers (rank 23)

- Every 10 titles at rank 23 = one tier. Tiers are permanent.
- NPC levels: 200–230 at tier 0, rising 10 levels per tier (tier 5: 250–280, tier 10: 300–330). All NPCs are elite.
- Level matters at the top: NPCs rise faster than a top brute levels, so the best builds settle around tier 10–12. A long-lived high-level brute can sweep the early tiers.
- The rank 23 ranking sorts by tier, then titles within the tier, then who reached the tier first.

### Time capsule

| Rule | Decision |
|---|---|
| Charges | 1 per rank-up and 1 per legend tier; up to 5 saved |
| Safety net | A brute with no charge that goes 14 days without a title gets one |
| Launch | Every existing brute gets 1 charge |
| Rewind | Up to 10 levels per charge; several charges can be spent at once |
| Lowest level | 1. The player accepts the consequences: no tournaments below 10, no boss below 5 |
| Refund | None. Levels are earned back |
| Boost | Double XP until the brute is back at the level it rewound from. With overlapping rewinds, the higher return level counts |
| Undo | Until the next daily reset. Entering a tournament ends it. Undoing restores the brute and the charges and turns the boost off |
| XP during the undo window | Fights are allowed and their XP counts. Level-ups wait until the daily reset or a tournament entry. Undoing removes that XP |
| Rank and divisions | Never changed by a rewind |
| Path journal | Every rewind saves the removed choices, stats, skills, weapons and pet. Owner-only, with a side-by-side compare. The public profile shows only a rewind count |

- Level-up options are fixed by the brute's ID and its path, so a rewind lets the player take the other branch but never reroll.
- Cost with the boost, at 30 XP a day: a 10-level rewind is about 15 days around level 100 and 24 days around level 200.

### Migration of existing brutes

- Ranks stay as they are.
- Old titles carry over as divisions at the same rank, at most one below the rank's count, so every brute needs one more win to rank up.
- Levels and stored XP stay. Waiting level-ups are recomputed with the new curve.
- Unopened tournaments pay under the new rules when opened.
- Last active = latest fight, or creation date if none. Rank reached = migration day.
- Every existing brute gets one time capsule charge.

### Pace

Assumptions: an active player earns about 30 XP a day and a lighter player about 23. The simulation ran on the original engine with brutes choosing the best expected opponent each fight (refilling list, elite opponents at +25%), tournament XP of 2 per win and 10 per title, brackets capped at 128, no level cap, and no time capsule.

| Brute | Build | Days to rank 23 (median of 5 runs) | Months |
|---|---|---|---|
| Albert | Mythic | 407 | 13.4 |
| Amelia | God | 463 | 15.2 |
| TorresB | God | 493 | 16.2 |
| TorresX | Mythic | 504 | 16.6 |
| Elite-1 | Elite rule | 710 | 23.4 |
| Elite-2 | Elite rule | 876 | 28.8 |
| Strong-1 | Strong rule | 1,102 | 36.3 |
| Strong-2 | Strong rule | 1,775 | 58.4 |
| Random-2 | Random | 1,780 | 58.6 |
| Random-1 | Random | 2,013 | 66.2 |

- Elite-rule builds land near the 20–24 month target. The best builds finish in about a year, and weak builds are slow but never stuck.
- Top brutes are held back by XP (they win 60–85% of tournaments); weak brutes are held back by titles. Albert is accepted as the outlier.
- Daily XP averaged about 29 across all brutes; top builds earned 45–55, mostly from training wins.

## Tournaments

- One NPC-only single-elimination tournament a day, from level 10.
- **Rewards:** 2 XP per fight won. Winning the final pays a 10 XP title instead of the final's 2, plus one division.
- **Hidden results:** the brute is snapshotted at entry and the whole bracket is simulated at once. Each fight is written to history and paid only when its round is opened. Rounds open in order, "Skip to result" opens the rest, and a double click never pays twice. A past day's unopened tournament is opened automatically when the brute next enters.
- **Draws:** rerun with seed + 1, up to 20 times, then settled by seed parity. None occurred in 1.77 million simulated fights.

### NPC mix

Fixed counts per bracket, random placement. The easy share is split half random, half first choice. A 16 bracket always has at least one elite.

| Ranks | Easy | Strong | Elite |
|---|---|---|---|
| 0–5 | 75% | 20% | 5% |
| 6–11 | 50% | 35% | 15% |
| 12–17 | 25% | 45% | 30% |
| 18–22 | 0% | 50% | 50% |
| 23 | 0% | 0% | 100% |

The mix is the bracket's makeup. Strong NPCs win their side more often, so later rounds hold more elites. The mix is tuned by simulated title rate.

### NPC brute types

| Type | Level-up rule |
|---|---|
| Random | Random option each level |
| First choice | Always option 0 |
| Strong | Option 0, but refuses any weapon outside tiers S–C and the skill Diesel |
| Elite | Option 0, but refuses any weapon outside tiers S–A and the skills Super speed and Diesel |
| Boss pool | Same as strong |

- "Refuse" means take the other option. Both options can't be refused in practice: when option 0 is a bonus, option 1 is always stats.
- Starting weapons are never filtered.

| Tier | Weapons |
|---|---|
| S | Sai, Flail, Trombone |
| A | Iron club, Scimitar, Big sword, Whip |
| B | Trident, Knife, Pan, Halberd, Sword |
| C | Bone club, Mug, Lance, Leek, Shuriken, Axe, Stick, War hammer |
| D | Keyboard, Racket, Fan |
| F | Wood club, Noodles, Chick |

## Training and boss

### Training

- 10 fights a day, no daily loss limit (an admin setting).
- The list always shows 8 opponents, each labelled by category:

| Category | Shown | Level | Win XP |
|---|---|---|---|
| Real players | 2 | 5 below to 10 above the brute | 2 |
| First choice | 2 | the brute's level | 2 |
| Strong | 2 | +10% | 3 |
| Elite | 2 | +20% | 4 |

- Fighting an opponent replaces it with a new one of the same category.
- Real-player slots skip the player's own account, admin brutes and brutes inactive 30 days. If no real brute is in range, the slots become random NPCs. A real opponent fights as it was when picked.
- **Elite cap switch:** when on, elite fights stop after 4 a day and the elite slots refill with strong opponents. When off, there is no limit. Both settings will be simulated before one is chosen as the default.
- Any loss or draw pays 1 XP.
- The defender of any fight sees it in its history with the replay and gets nothing.

### Boss

- Unlocks at level 5. One attempt a day, separate from training. Win 10 XP, loss 1 XP.
- Each brute has its own boss: the winner of a 256-brute single elimination among boss-pool NPCs.
- Its base level is 25% above the brute's level when the boss is created. It stays until beaten.
- Every 5 straight losses against it, it loses 2 levels, never going below 10% under its base.
- When beaten, the next boss is created at its new base plus 2 levels for each boss beaten in a row without a loss. One loss resets that streak.

## Social

### Profiles

- A brute's look, level, rank and division or legend tier, record (losses included), recent fights, tower medals with its best floor per rank, and a rewind count.
- Nothing from an unopened tournament ever appears.

### Challenges

- 3 a day per account. No XP. No level limit.
- One challenge per target brute per day. Never your own brutes or admin brutes.
- Players can't opt their brutes out.
- Challenges don't use training fights and are blocked while a level-up waits.
- Started from profiles, ranking pages and the Hall of Fame. Shown in both brutes' histories.
- The only rewards are the "challenges won" board and the profile record.
- **"Challenges won" board:** counts attacks and defences, but only when the loser is at most 10 levels lower and its account has a brute at level 10 or above, once per opposing account per day.

### Rankings

- One list per rank, opening on the viewer's rank with their brute highlighted and their other brutes marked.
- Ranks 0–22: divisions at the rank, then level, then who reached the rank first.
- Rank 23: legend tier, then titles within the tier, then who reached the tier first.
- Each entry shows places moved since the last rebuild.
- Brutes whose owner hasn't fought or entered a tournament in 30 days are hidden. Admin brutes never appear.

### Hall of Fame

| Group | Boards |
|---|---|
| Progress | Rank, level, legend tier, titles, bosses beaten |
| Attributes | HP, strength, agility, speed (raw values) |
| Single fight | Hardest hit, most damage in one fight |
| Career totals | Damage dealt, damage taken, dodges, blocks, disarms, weapons thrown, enemy pets killed, life restored |
| Fighting | Wins, win rate (100+ fights), best win streak, challenges won |
| Tower | Highest floor ever, tower medals |

- Every board is per brute. Each shows the top 10, a "see all" list and the viewer's own position.
- **Single-fight records** count every fight type, tournaments and challenges included.
- **Career totals, wins and win rate** count only training and boss fights the owner started, from launch day on.
- **Monthly tabs** for wins, bosses beaten and challenges won. Each month is archived under its name ("January 2027"), and its winners appear in the Everyone feed when it closes.
- **Ties** share a position (=3, =3, 5), lower level listed first, then the older brute. A top 10 shows "+N more tied".
- Inactive brutes stay. Admin brutes and deleted brutes never appear.

### Rebuild schedule

- Rankings and the Hall of Fame rebuild at 00:00 and 12:00 Paris time.
- Both pages show the server time and a "last updated" label. A missed rebuild runs at startup.

## Home

- **Home screen, top to bottom:**
  1. News as a slim line that expands.
  2. The player's brutes.
  3. The feed.
- **Brute rows:** level, rank and division or legend tier, fights left out of 10, boss status, tournament status (enter, rounds to open, done, or the unlock level), level-up waiting, capsule charges.
- **Brute picker:** a portrait strip on every Classic page that jumps to a brute's cell. Players can drag to reorder it; creation order is the default. A brute is marked "to do" while it has training fights left, its boss attempt unused, today's tournament not entered, unopened rounds or a waiting level-up. Otherwise it shows "done for today".
- **News:** posts written in the admin panel, with a link to older posts and a mark for unread ones.
- **Feed, Mine:** challenges received with their result, rank-ups, divisions, boss wins, legend tier-ups, new slots and monthly board placements.
- **Feed, Everyone:** rank-ups (from any rank at launch; the minimum rank is a setting to raise as the game grows), legend tier-ups, new Hall of Fame leaders and monthly winners.
- Anything from a tournament appears only after its round is watched or skipped.
- Feed entries stay for a week. The Mine tab shows an unread count.
- **Brute slots:**
  - Every account starts with 3, plus one the first time any of its brutes reaches rank 4, 8, 12, 16 and 20, for 8 at most.
  - Slots are permanent and each threshold counts once per account.
  - Deleting a brute frees its slot, but earned thresholds don't come back.
  - Accounts already over the limit keep their brutes, and an admin per-player override still wins.

## Deferred

- **Weekly battle tower:** fully specified below; built as stage 5, after stages 1–4.
- **Masters and pupils:** deferred. If built, reward only pupil milestones that need real play, from separate active accounts, with a cosmetic or a capsule charge rather than XP, and a limit on pupils per master.
- **Player-only tournaments by level range:** deferred until the player base can fill brackets.
- **Notifications outside the site** (email or push): deferred.

### Weekly battle tower

| Rule | Decision |
|---|---|
| Towers | One per rank each week; rank 23 has one for all tiers, starting at level 200 |
| Reset | Monday 00:00 Paris time |
| Rank lock | A brute climbs the tower of the rank it held on its first try that week |
| Floors | Floor 1 = the rank's entry level; each floor adds 4% of that level (at least 1); elite NPCs; at most 200 floors |
| A try | One fresh fight per floor; ends at the first loss, and a draw counts as a loss; the brute is snapshotted at the start |
| Tries | 3 a week; each try uses a seed shared by everyone at the rank |
| Watching | Floors are revealed one by one, with a skip button |
| Unlock | Level 10, with the same gate exemption as tournaments |
| Score | Highest floor level beaten, then fewest tries, then total floors |
| Rewards | Weekly podium of 3 with gold, silver and bronze (full ties share the medal); an all-time record per rank; Hall of Fame boards for highest floor ever and tower medals; no XP |

In simulation at level 150, four weeks produced four different winners. The tower rewards consistency more than raw strength.

## Changes from the brief

| Item | Brief said | Decided | Why |
|---|---|---|---|
| Level cap | Cap = top NPC level + 20 | No cap; an entry gate per rank, kept for the rest of the rank once reached | Caps stalled weak brutes for years; the gate lets everyone finish |
| Rank table | NPC ranges 10–15 up to 200–250, caps 35–259 | Ranges 10–15 up to 192–200, rank 11 at level 100, rank 23 at 200 | Brutal Legend around level 100 and rank 23 around 200 |
| XP curve | 60 + 1 per 5 levels after level 30 | 60 + 1 per 2 levels after level 30 | Puts a solid build at 20–24 months instead of about 15 |
| Divisions | 3–6 per rank, bracket doubling every division to 256 | 3–10 per rank, bracket doubling every 2 divisions to 128 | More milestones without 8-win brackets stalling mid-tier builds |
| Rank 23 | NPCs at the brute's entry level ±50, titles keep counting | Legend tiers every 10 titles, fixed ranges from 200–230, +10 per tier | An endless ladder that ranks builds and keeps top players logging in |
| Title XP | 5, 10, 15, 20, then 25 | A flat 10, paid instead of the final's 2 | Slowed top brutes 9–15% in simulation |
| Training list | 1 boss, 2 real, 2 first choice, 2 B/C, 2 S/A, all at the brute's level | 2 real (−5 to +10), 2 first choice, 2 strong (+10%), 2 elite (+20%), refilling after each fight; elite cap switch | Harder opponents for higher XP; the switch tests whether elite farming needs a limit |
| NPC types | B/C and S/A filters | Strong (S–C, no Diesel) and elite (S–A, no Super speed or Diesel) | Matches the designer's measured weapon tiers and skill picks |
| Boss | Stays at its creation level until beaten | +25% base, streak raises the next boss, losses lower it to at most 10% under base | Top brutes beat a fixed boss 95% of the time; weak brutes almost never |
| Rank 23 NPC clamp | Clamped to level 350 | Removed | The engine handles any reachable level, and tiers set the ranges |
| Time capsule | At the cap, rewind up to 5 levels, with an XP refund | Charges from rank-ups and tiers (up to 5), 10 levels each, no refund, double-XP boost, undo until reset, path journal | Gives control without free respecs; the cap no longer exists |
| Migration | Move brutes up to the rank whose cap fits their level | Keep ranks; titles carry over as divisions, capped one below | With no cap, no brute is stuck, and nobody skips ranks |
| Challenges | No limits beyond 3 a day | Plus one per target per day, no opt-out, board counted only against nearby levels | Prevents pestering and board farming by alts |
| Hall of Fame | Totals from training and boss fights | Single-fight records from every fight; monthly tabs with archives; arrows on rankings | Records are moments that can't be farmed; monthly tabs give newer players a chance |
| Everyone feed | Rank-ups from rank 6 | From any rank at launch, as a setting | A small player base needs a lively feed |
| Feed history | Not specified | One week | Keeps the feed current |
| Battle tower | Deferred idea | Fully specified, built as stage 5 | Already simulated; the long-term loop needed it |

## Still open

- **Final simulation run.** Confirm the pace with the refilling training list at +20% elites and +10% strong, the elite cap switched on and off, the time capsule rules, and a full year at rank 23 with legend tiers. Question: does an elite-rule build still land at 20–24 months, and should the elite cap default to on or off?
- **Gradual NPC mix.** Should the mix change a little every rank instead of in four bands? Test it in the final run and adopt it only if it clearly helps.
- **Names, icons and arenas for ranks 12–23.** Waiting on the art.
