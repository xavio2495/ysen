<div align="center">

<h1><picture><source media="(prefers-color-scheme: dark)" srcset="web/public/wordmark.svg" /><img width="320" alt="Ysen" src="media/wordmark-light.svg" /></picture></h1>

### **Be the market maker: a one-minute arena on Solana where the best liquidity range wins.**

Pick a price range on SOL and a fee. A MagicBlock rollup scores every range on every tick, fees earned minus what arbitrage took, and the best one wins a Crown card on Solana.

[![Network: Solana devnet](https://img.shields.io/badge/Network-Solana_devnet-222222?style=flat-square&logo=solana&logoColor=white)](#deployments)
[![MagicBlock Ephemeral Rollup](https://img.shields.io/badge/MagicBlock-Ephemeral_Rollup-E8293F?style=flat-square)](#why-magicblock)
[![Hydra crank](https://img.shields.io/badge/Ticks-Hydra_crank-6E0A1C?style=flat-square)](#one-round-from-seat-to-crown)
[![VRF order flow](https://img.shields.io/badge/Order_flow-VRF-6E0A1C?style=flat-square)](#one-tick)
[![Magic Action](https://img.shields.io/badge/Crown-Magic_Action-6E0A1C?style=flat-square)](#one-round-from-seat-to-crown)
[![Anchor 1.0.2](https://img.shields.io/badge/Anchor-1.0.2-222222?style=flat-square)](#reproduce-locally)
[![Node 24](https://img.shields.io/badge/Node-24-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)](#reproduce-locally)
[![MagicBlock · Solana Blitz v11](https://img.shields.io/badge/MagicBlock-Solana_Blitz_v11-E8293F?style=flat-square)](#why-magicblock)

**[Why](#why-it-matters)** · **[Try it](#try-it)** · **[How it works](#how-it-works)** · **[Scoring](#scoring)** · **[Feature → code → test](#feature--code--test)** · **[Proof](#proof-on-devnet)** · **[Reproduce](#reproduce-locally)** · **[Deployments](#deployments)**

</div>

| | |
|---|---|
| **Hackathon** | MagicBlock · Solana Blitz v11, "Play the Market" |
| **Network** | Solana devnet and MagicBlock's devnet rollup |
| **To play** | a browser: no wallet, no sign-up, no SOL |
| **A round** | 150 prices in about 60 seconds, up to 6 seats |
| **One keyless check** | `node scripts/devnet.ts round 1 150 100` in [Quick check](#quick-check-no-keys) |

| 149 of 149 | 2,121 of 2,121 | 60 s | 0 SOL | 27,829 CU |
|---|---|---|---|---|
| scored ticks equal to the reference scorer, in each of two devnet rounds | numbers identical when a browser recomputed its own round | for 150 prices, one about every 400 ms | needed by a guest to join, start, move and win | for a tick that scores six seats |

**Ysen** puts you on the other side of the trade. Most trading games ask you to bet on the price. Here you are the liquidity provider: you choose where to quote and what to charge, traders pay you fees while the price stays in your range, and every price move costs you. One minute later you know whether you beat the house traders, and whether you beat doing nothing.

![A live round: the price inside your range, the score of each trader and the order flow](media/round-live.jpg)

## Why it matters

- **Liquidity providers are the other half of every swap.** Someone has to quote the price a trader takes. That job decides how good on-chain markets are, and few people have ever tried it.
- **Fees hide the loss.** A dashboard shows the fees a position earned. The money lost to faster traders on each price move is rarely shown beside them.
- **A minute teaches it.** Ysen shows both numbers side by side, live, for your range and everyone else's. Too narrow, too wide or too cheap a fee is something you see happen.

## Why MagicBlock

The scorer runs inside the rollup, about 2.5 times a second, for every seat, with each price stored on the account. Each MagicBlock part carries part of that:

| Part | What it does in Ysen | Code |
|---|---|---|
| **Ephemeral Rollup** | Scores every seat on every tick and stores each price. Players join, start and move their range there with no fee | [`tick`](programs/ysen/src/lib.rs#L397) |
| **Hydra crank** | Fires each tick on schedule. The program accepts a tick only from the round's own crank | [`start`](programs/ysen/src/lib.rs#L267), [`tick`](programs/ysen/src/lib.rs#L397) |
| **Oracle on the rollup** | Supplies the live SOL price each tick reads | [`tick`](programs/ysen/src/lib.rs#L397) |
| **VRF** | Seeds the order flow, whales included, after the seats are filled and the round has started | [`vrf_callback`](programs/ysen/src/lib.rs#L386) |
| **Magic Action** | Runs `award` on Solana when the round is committed, which mints the Crown | [`settle`](programs/ysen/src/lib.rs#L435), [`award`](programs/ysen/src/lib.rs#L606) |

## The problem

- **Market making is a black box.** People deposit into a pool, watch the fees grow, and learn much later whether the position paid.
- **Width and fee are guesses.** A narrow range earns more and loses more. A high fee earns more per trade and gets fewer of them. There is nowhere to build a feel for it.
- **Games ask for trust.** When a server keeps the score, players take its word for the prices, the luck and the result.
- **Wallets come first.** A new player meets an install, a seed phrase and a faucet before the first move.

## How Ysen solves it

1. **Two choices.** Drag a range, pick a fee: 0.05%, 0.30% or 1.00%. That is the whole strategy, and it is the real one.
2. **Scored on chain, every tick.** The rollup program adds fees and subtracts the arbitrage loss for each seat, and compares it with passive liquidity spread over every price.
3. **Luck nobody can pick.** The random seed arrives after the round has started, and each tick's order flow also depends on that tick's price.
4. **A result you can recompute.** The account keeps every price, the seed and each range. **Recompute the round** scores the round again in your browser and compares it number by number.
5. **Play first.** The browser makes a guest key. No wallet pop-up at any point.

Around this, Ysen adds:

- **House traders.** Tight Tina, Wide Walt and Sniper Tax fill free seats, so a round always has rivals.
- **One move per round.** Re-centre your range once, at a cost, when the price runs away.
- **Replays.** Play recorded SOL prices from a crash, a squeeze or a choppy market, labelled as replays.
- **An owned Crown.** The winner's card is a Metaplex Core asset, with the round's result on it.

## Try it

### Quick check (no keys)

This plays a full round on devnet from a new key with 0 SOL, and compares every state it receives with the reference scorer:

```sh
pnpm install
node scripts/devnet.ts round 1 150 100      # crash replay, a range of ±1.50%, 1.00% fee
```

### In the browser

```sh
pnpm web                                    # opens the client on devnet
```

1. **Press Play now and choose a market.** The live SOL price, or a replay.
2. **Set your range and fee,** then take a seat and start the round.
3. **Watch the score.** Solid bars are fees and striped bars are losses, for every trader. Whales and snipers appear in the order flow list.
4. **Move once,** if the price leaves you behind.
5. **Check the result.** Open the Crown card on Solana, then press **Recompute the round**.

![A won round: the final ranking and the link to the Crown card](media/round-won.jpg)

Play at [ysen.xavio.dev](https://ysen.xavio.dev). Open `/play?demo` to practise in a local simulation. `/how-it-works` explains the score, `/crowns` lists the latest rounds, and `/verify` recomputes the last one.

## How it works

### System architecture

```mermaid
flowchart TB
    subgraph Browser["Your browser"]
        UI["Client<br/>range, fee, live score"]
        Key["Guest key"]
        Replay["Reference scorer<br/>verify one tick"]
    end

    subgraph ER["MagicBlock Ephemeral Rollup"]
        Arena["Arena account<br/>seats, prices, seed, scores"]
        Tick["tick<br/>scores every seat"]
        Hydra["Hydra crank"]
        VRF["VRF"]
        Oracle["SOL price feed"]
        Rec["Recorded prices"]
    end

    subgraph Base["Solana devnet"]
        Saved["Arena, committed"]
        Award["award"]
        Crown["Crown card<br/>Metaplex Core"]
    end

    UI --> Key -->|"join, start, move"| Arena
    Hydra -->|"about every 400 ms"| Tick
    Oracle --> Tick
    Rec --> Tick
    VRF -->|"seed"| Arena
    Tick --> Arena
    Arena -->|"live updates"| UI
    Arena --> Replay
    Arena -->|"commit"| Saved
    Arena -->|"Magic Action"| Award
    Saved --> Award --> Crown
```

### One round, from seat to Crown

```mermaid
sequenceDiagram
    autonumber
    actor P as Player
    participant A as Arena (rollup)
    participant V as VRF
    participant H as Hydra crank
    participant S as Solana

    P->>A: join_free: range and fee
    P->>A: start
    A->>V: ask for randomness
    A->>H: schedule the ticks
    V-->>A: vrf_callback: seed for this round only
    loop 149 scored ticks
        H->>A: tick: read the price, score every seat
        A-->>P: new scores
    end
    opt once per round
        P->>A: rebalance: new range, at a cost
    end
    P->>A: settle: pick the winner
    A->>S: commit the Arena
    A->>S: Magic Action: award
    S-->>P: Crown card
```

`award` reads the committed result and pays or mints once. Anyone may send it again, so a Crown never depends on a single delivery.

### One tick

```mermaid
flowchart LR
    P["New price"] --> L["Arbitrage loss<br/>for the part of the move in range"]
    P --> F{"Order flow<br/>seed + tick + price"}
    F --> N["Everyday trades"]
    F --> W["Whale: 12 times the volume"]
    F --> S["Snipers: after a jump<br/>larger than the fee"]
    N --> E["Fees, shared by liquidity in range"]
    W --> E
    S --> E
    L --> R["Score"]
    E --> R
    B["Passive benchmark"] --> R
```

## Scoring

For each tick, with `L` the liquidity, `P` the price and `r` the log price move:

```
loss   = L · √P · r² / 4                      for the part of the move inside your range
fees   = order flow × your fee × your share of the liquidity in range
score += (fees − loss − moving cost) − (fees − loss of a passive full-range position)
```

The loss term is **loss-versus-rebalancing**, from [Automated Market Making and Loss-Versus-Rebalancing](https://arxiv.org/abs/2208.06046) by Milionis, Moallemi, Roughgarden and Zhang. Losses round up and fees round down. The maths exists twice, in Rust for the program and in TypeScript for the browser, in whole numbers only, and shared test vectors hold the two to the same last digit.

| House trader | Range | Fee | Idea |
|---|---|---|---|
| **Tight Tina** | ±0.08% | 0.05% | earns fast while the price sits still |
| **Wide Walt** | ±0.40% | 0.30% | stays in range longer |
| **Sniper Tax** | ±0.12% | 1.00% | charges the traders who arrive after a jump |

## Feature → code → test

Round tests run the built program on MagicSVM, in [`tests/arena.rs`](tests/arena.rs).

| Feature | Code | Test |
|---|---|---|
| A guest with 0 SOL plays a whole round | [`join_free`](programs/ysen/src/lib.rs#L248), [`start`](programs/ysen/src/lib.rs#L267) | [`guests_without_sol_play_a_free_round`](tests/arena.rs#L110) |
| Scoring, equal in Rust and TypeScript | [`math.rs`](programs/ysen/src/math.rs), [`index.ts`](packages/scorer/src/index.ts) | [`matches_golden_vectors`](programs/ysen/src/math.rs#L138), [`golden.json is current`](packages/scorer/test/scorer.test.ts#L107) |
| Arbitrage loss only inside the range | [`lvr`](programs/ysen/src/math.rs#L64) | [`LVR is zero outside the range and capped at its edge`](packages/scorer/test/scorer.test.ts#L43) |
| Order flow with whales and snipers | [`flow`](programs/ysen/src/math.rs#L96) | [`snipers trade only past the tier…`](packages/scorer/test/scorer.test.ts#L60), [`a whale multiplies the noise…`](packages/scorer/test/scorer.test.ts#L67) |
| Random seed accepted for its own round only | [`vrf_callback`](programs/ysen/src/lib.rs#L386) | [`a_late_seed_is_ignored`](tests/arena.rs#L326) |
| One range move per round | [`rebalance`](programs/ysen/src/lib.rs#L410) | [`rebalancing costs half the position…`](packages/scorer/test/scorer.test.ts#L81) |
| The Crown, minted once through the Magic Action | [`settle`](programs/ysen/src/lib.rs#L435), [`award`](programs/ysen/src/lib.rs#L606) | [`a_free_win_mints_one_crown_through_the_magic_action`](tests/arena.rs#L218) |
| Rounds with a test-USDC pot, paid once | [`join`](programs/ysen/src/lib.rs#L168), [`award`](programs/ysen/src/lib.rs#L606) | [`the_pot_reaches_the_winner_once`](tests/arena.rs#L354) |
| Refunds for void rounds and abandoned lobbies | [`refund`](programs/ysen/src/lib.rs#L664) | [`void_rounds_and_abandoned_lobbies_refund_everyone`](tests/arena.rs#L416) |
| Replays of recorded prices | [`create_scenario`](programs/ysen/src/lib.rs#L108) | [`replays_run_on_recorded_prices`](tests/arena.rs#L480) |
| Verify one tick in the browser | [`replay.ts`](web/src/replay.ts#L29), [`Verify.tsx`](web/src/Verify.tsx) | [`a finished round recomputes every state…`](web/test/replay.test.ts#L35) |

## Proof on devnet

Rollup links open Solana Explorer pointed at MagicBlock's devnet rollup. Round 3 was played in the browser, by a guest with 0 SOL.

| What | Where | Tx |
|---|---|---|
| Arena 1 created, then delegated to the rollup | Solana | [`5kELxi6Y…NvVK`](https://explorer.solana.com/tx/5kELxi6YjXoHr3UuuDZN8JdZv4YrCxCsk36MLhAwydR6epigyYgw9PYhwQvjuEi3kNekKKcJNfMxijiRXEx5NvVK?cluster=devnet), [`4YPPfXyf…5CaB`](https://explorer.solana.com/tx/4YPPfXyfgbcY2APQWYwpFL8DSVQX9GrNn3dgAXfNwdEURhZ3n2SCuXCw367eMZ73dJGRoEAgFdkJt5UYQfxp5CaB?cluster=devnet) |
| Round 3: the guest takes a seat | Rollup | [`hLmd6mY1…NSCZ`](https://explorer.solana.com/tx/hLmd6mY1Sxspvan9wdSDbCUHkSBZqu61y2bg9zQFBzGF3uYZqLkVpmibDVqtw51xxbxjgwmNSU4ZA8j1gCHNSCZ?cluster=custom&customUrl=https%3A%2F%2Fdevnet-as.magicblock.app) |
| Round 3: started, with randomness requested and the crank scheduled | Rollup | [`33g5WbQ2…rAhm`](https://explorer.solana.com/tx/33g5WbQ22bj5gF7uNVWmdYwBGaKLLwxBcWc9smuBx9CJVQA4Pj68rPWuLXrqo6MxgSoHd6PqGrVMbKBmSx8drAhm?cluster=custom&customUrl=https%3A%2F%2Fdevnet-as.magicblock.app) |
| Round 3: the random seed arrives | Rollup | [`3xEjgQEB…2yFi`](https://explorer.solana.com/tx/3xEjgQEBJvLNpheNgJjw6xSwkdrJfxJax34ib7YStXJrSbLfiqXEqtaCUVDjjm2Gg3VbEHWcZ8VBrvt6Yue22yFi?cluster=custom&customUrl=https%3A%2F%2Fdevnet-as.magicblock.app) |
| Round 3: the guest moves the range | Rollup | [`3YJqd7rN…j27y`](https://explorer.solana.com/tx/3YJqd7rNNfuu6PMPx4eRuScf57qi1rM7vU7PRGzfaZEMpFZjpJYDv8M1udM3VBQt6Rk8ju7yNbiPT56LGMJBj27y?cluster=custom&customUrl=https%3A%2F%2Fdevnet-as.magicblock.app) |
| Round 3: one scored tick, sent by the crank | Rollup | [`2md93Qh1…SkBT`](https://explorer.solana.com/tx/2md93Qh1WSees1bepW9FopmpCBhxQMVAjCPxt5kNFs5ipXeWf9X96939hWiHAZnMvn7GQtJ48otzd44ibeSSkBT?cluster=custom&customUrl=https%3A%2F%2Fdevnet-as.magicblock.app) |
| Round 3: settled | Rollup | [`5Jrchyjg…k4kV`](https://explorer.solana.com/tx/5Jrchyjg92gEJc2zHsWVjdYSfkvygyvMB8JnRwkd1uRVCNMoW14xXwkpynmGswUDFTRbiZYvkUXiuzABWSfik4kV?cluster=custom&customUrl=https%3A%2F%2Fdevnet-as.magicblock.app) |
| **Round 3: the Crown minted by the Magic Action** | Solana | [`U5oV6iuY…ExyZ`](https://explorer.solana.com/tx/U5oV6iuYqhFS3GWhDp2rujF2donwNPdYSBU8v3fYzThAd5st3cRuDWYhqtibvvYyVbxCNsgR2bdmAaWfYqCExyZ?cluster=devnet), card [`E3ngUXWL…KsHM`](https://explorer.solana.com/address/E3ngUXWL5sAVAdxy5UsAS2LRvaxUJydrbx2nqpgyKsHM?cluster=devnet) |
| **Round 2: the Crown minted by the Magic Action** | Solana | [`4Q4QJWrQ…Xb9D`](https://explorer.solana.com/tx/4Q4QJWrQy3KZYon2yWCBdUPVJrtiPqX5QjJ2JDQHpNeSHc2ZKBJAtcCAeHBQJ2kjoRguPybBg1pebygcpMuUXb9D?cluster=devnet), card [`GMVveskS…z6bC`](https://explorer.solana.com/address/GMVveskS1SuH8A6P6ojXNa5z4Jbv7RrFL6NmK52xz6bC?cluster=devnet) |

### Measured

| | Result |
|---|---|
| Scored ticks equal to the reference scorer, live-price round and crash replay | 149 of 149 in each |
| Numbers recomputed in the browser after round 3 (100 random ticks and the final totals) | 2,121 of 2,121 identical |
| Time for 150 prices | 59.8 s and 59.9 s |
| Randomness, from start to seed | 389 ms and 619 ms |
| A tick with six seats (MagicSVM) | 27,829 compute units |

### Test results

| Suite | Passed |
|---|---|
| Full rounds on MagicSVM | 10 of 10 |
| Program maths | 3 of 3 |
| Reference scorer | 12 of 12 |
| Client | 12 of 12 |

## Reproduce locally

**Prerequisites:** Rust, the Solana CLI 4.4 or later, Anchor 1.0.2, Node 24 and pnpm.

```sh
pnpm install
pnpm build                                        # the program, its interface file and types

# Tests
cargo test --manifest-path tests/Cargo.toml       # full rounds, no validator needed
cargo test -p ysen                                # program maths against the shared vectors
(cd packages/scorer && pnpm test)                 # reference scorer
(cd web && pnpm test)                             # client

# Client
pnpm web

# A devnet round, checked against the scorer: [scenario] [half width in bps] [fee in bps]
node scripts/devnet.ts round 1 150 100
```

| Folder | What is in it |
|---|---|
| [`programs/ysen`](programs/ysen) | The Solana program |
| [`packages/scorer`](packages/scorer) | The reference scorer, shared vectors and recorded prices |
| [`tests`](tests) | Round tests on MagicSVM |
| [`web`](web) | The client |
| [`scripts`](scripts) | Devnet setup and test rounds |

## Deployments

| What | Address on Solana devnet |
|---|---|
| Ysen program | [`3Ay6AfQPC6pQzRuPKrsafHvAzSxQr7XttZ1XcVH4StNg`](https://explorer.solana.com/address/3Ay6AfQPC6pQzRuPKrsafHvAzSxQr7XttZ1XcVH4StNg?cluster=devnet) |
| Arena 1, free to play | [`CAwpuiXMQhj6uqfjQk8VGZghVvY2oNxgCf8Ki7PH8P9K`](https://explorer.solana.com/address/CAwpuiXMQhj6uqfjQk8VGZghVvY2oNxgCf8Ki7PH8P9K?cluster=devnet) |

## Built with

MagicBlock Ephemeral Rollups, Hydra, VRF, Magic Actions, the rollup price feed and MagicSVM; Anchor 1.0.2; Metaplex Core; Next.js 16, React 19, Tailwind 4 and `@solana/web3.js`. The delegation, crank and Magic Action code follows the patterns in MagicBlock's [engine examples](https://github.com/magicblock-labs/magicblock-engine-examples).

<br>

<div align="center">

<h3>Built By

[Immanuel](https://github.com/xavio2495)

</h3>
</div>
