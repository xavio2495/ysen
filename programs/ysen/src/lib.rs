use anchor_lang::prelude::*;
use anchor_lang::solana_program::sysvar::SysvarId;
use anchor_lang::system_program::{transfer, Transfer};
use anchor_lang::InstructionData;
use anchor_spl::associated_token::get_associated_token_address;
use anchor_spl::token::{self, Mint, Token, TokenAccount};
use bytemuck::Zeroable;
use ephemeral_rollups_sdk::anchor::{commit, delegate, ephemeral, vrf, vrf_callback};
use ephemeral_rollups_sdk::consts::{EPHEMERAL_VAULT_ID, MAGIC_PROGRAM_ID};
use ephemeral_rollups_sdk::cpi::{DelegateConfig, DELEGATION_PROGRAM_ID};
use ephemeral_rollups_sdk::crank::hydra::{
    ephemeral as hydra_cpi, find_ephemeral_crank_pda, require_hydra_crank, CreateArgs,
};
use ephemeral_rollups_sdk::ephem::{CallHandler, MagicIntentBundleBuilder};
use ephemeral_rollups_sdk::pda::ephemeral_balance_pda_from_payer;
use ephemeral_rollups_sdk::vrf::{
    consts::{program_identity_pubkey, DEFAULT_EPHEMERAL_QUEUE},
    instructions::{
        create_request_high_priority_scoped_randomness_ix_const, RequestRandomnessParams,
    },
    types::SerializableAccountMeta,
};
use ephemeral_rollups_sdk::{ActionArgs, ShortAccountMeta};
use hydra_api::instruction::{SchedMeta, ScheduledIx};

pub mod error;
pub mod math;
pub mod metaplex;
pub mod state;

use error::YsenError;
use state::*;
use std::cell::RefMut;

declare_id!("3Ay6AfQPC6pQzRuPKrsafHvAzSxQr7XttZ1XcVH4StNg");

/// The only rollup validator an arena may be delegated to: it could write any result.
pub const VALIDATOR: Pubkey = pubkey!("MAS1Dt9qreoRMQ14YQuhg8UTZMMzDdKhmkZMECCzk57");
/// SOL/USD oracle feed on the rollup.
pub const FEED: Pubkey = pubkey!("ENYwebBThHzmzwPLAQvCucUTsjyfBSZdD9ViXksS4jPu");
pub const FEED_OWNER: Pubkey = pubkey!("PriCems5tHihc6UDXDjzjeawomAwBduWMGAi8ZUjppd");
const ARENA_SIZE: usize = 8 + std::mem::size_of::<Arena>();
/// Hydra's rollup program, which runs the crank.
pub const HYDRA: Pubkey = pubkey!("eHyd5BU8QffvHi4GnXwxrK4WpS7pM2x9UGKHBWii7mf");
const MAX_PRICE_AGE: i64 = 5;
/// Entry prices from $1 to $100,000 keep the scoring maths inside its integer types.
const PRICES: std::ops::RangeInclusive<u64> = 100_000_000..=10_000_000_000_000;

/// Paid on the rollup by the arena, so players need no SOL: refundable crank rent,
/// Magic Action fees, and 0.001 SOL per commit from the 26th on.
pub const ARENA_RESERVE: u64 = 20_000_000;
/// Rent and Core's fee for about four Crowns. Anyone can top up the escrow with a plain transfer.
pub const ESCROW_RESERVE: u64 = 20_000_000;
/// One commit fee and the action fee, with enough left for the next cranks' rent.
const COMMIT_COST: u64 = 1_100_000;
pub const ESCROW_INDEX: u8 = 255;
const AWARD_CU: u32 = 200_000;
const TICK_CU: u32 = 100_000;

const LOBBY_SECONDS: i64 = 60;
/// Rollup slots are 10 ms.
const OVERDUE_SLOTS: u64 = 6_000;
pub const FAUCET_AMOUNT: u64 = 100_000_000;

#[ephemeral]
#[program]
pub mod ysen {
    use super::*;

    pub fn create_arena(
        ctx: Context<CreateArena>,
        id: u64,
        entry: u64,
        ticks_total: u16,
        interval_slots: u64,
    ) -> Result<()> {
        require!(
            (30..=MAX_TICKS as u16).contains(&ticks_total)
                && (10..=500).contains(&interval_slots)
                && entry <= u64::MAX / MAX_SEATS as u64,
            YsenError::BadArena
        );
        for (to, lamports) in [
            (ctx.accounts.arena.to_account_info(), ARENA_RESERVE),
            (ctx.accounts.escrow.to_account_info(), ESCROW_RESERVE),
        ] {
            let from = ctx.accounts.authority.to_account_info();
            transfer(
                CpiContext::new(ctx.accounts.system_program.key(), Transfer { from, to }),
                lamports,
            )?;
        }
        let mut arena = ctx.accounts.arena.load_init()?;
        arena.id = id;
        arena.round = 1;
        arena.authority = ctx.accounts.authority.key();
        arena.entry = entry;
        if entry > 0 {
            arena.mint = test_mint();
        }
        arena.ticks_total = ticks_total;
        arena.interval_slots = interval_slots;
        arena.bump = ctx.bumps.arena;
        Ok(())
    }

    /// `id` 0 means the live oracle, so scenarios start at 1.
    pub fn create_scenario(
        ctx: Context<CreateScenario>,
        id: u8,
        name: [u8; 32],
        recorded_at: i64,
    ) -> Result<()> {
        require!(id > 0, YsenError::BadScenario);
        let mut scenario = ctx.accounts.scenario.load_init()?;
        scenario.authority = ctx.accounts.authority.key();
        scenario.id = id;
        scenario.name = name;
        scenario.recorded_at = recorded_at;
        scenario.bump = ctx.bumps.scenario;
        Ok(())
    }

    pub fn write_scenario(
        ctx: Context<WriteScenario>,
        offset: u16,
        prices: Vec<u64>,
    ) -> Result<()> {
        let mut scenario = ctx.accounts.scenario.load_mut()?;
        let end = offset as usize + prices.len();
        require!(
            offset <= scenario.len && end <= MAX_TICKS && prices.iter().all(|p| PRICES.contains(p)),
            YsenError::BadScenario
        );
        scenario.prices[offset as usize..end].copy_from_slice(&prices);
        scenario.len = scenario.len.max(end as u16);
        Ok(())
    }

    pub fn init_test_mint(ctx: Context<InitTestMint>) -> Result<()> {
        metaplex::name_test_mint(
            &ctx.accounts.token_metadata_program,
            &ctx.accounts.metadata,
            &ctx.accounts.mint.to_account_info(),
            &ctx.accounts.payer.to_account_info(),
            &ctx.accounts.system_program.to_account_info(),
            &[b"mint", &[ctx.bumps.mint]],
        )
    }

    /// Mints 100 test USDC, which has no value.
    pub fn faucet(ctx: Context<Faucet>) -> Result<()> {
        token::mint_to(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                token::MintTo {
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.user_token.to_account_info(),
                    authority: ctx.accounts.mint.to_account_info(),
                },
                &[&[b"mint", &[ctx.bumps.mint]]],
            ),
            FAUCET_AMOUNT,
        )
    }

    /// `session` may start the round and rebalance for the player; default for none.
    pub fn join(
        ctx: Context<Join>,
        lo_bps: i16,
        hi_bps: i16,
        tier_bps: u16,
        session: Pubkey,
    ) -> Result<()> {
        let entry = {
            let mut arena = ctx.accounts.arena.load_mut()?;
            require!(arena.entry > 0, YsenError::PaidOnly);
            let owner = ctx.accounts.player.key();
            take_seat(&mut arena, owner, session, lo_bps, hi_bps, tier_bps)?;
            arena.entry
        };
        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                token::Transfer {
                    from: ctx.accounts.player_token.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.player.to_account_info(),
                },
            ),
            entry,
        )
    }

    pub fn leave(ctx: Context<Leave>) -> Result<()> {
        let accounts = &ctx.accounts;
        let (id, bump, entry) = {
            let mut arena = accounts.arena.load_mut()?;
            require!(arena.status == LOBBY, YsenError::WrongPhase);
            let player = accounts.player.key();
            let i = arena
                .seats
                .iter()
                .position(|s| s.kind == SEAT_PLAYER && s.owner == player)
                .ok_or(YsenError::NotSeated)?;
            arena.seats[i] = Seat::zeroed();
            arena.seat_count -= 1;
            (arena.id, arena.bump, arena.entry)
        };
        pay_from_vault(
            &accounts.token_program,
            &accounts.vault,
            &accounts.player_token,
            &accounts.arena.to_account_info(),
            id,
            bump,
            entry,
        )
    }

    pub fn delegate_arena(ctx: Context<DelegateArena>) -> Result<()> {
        let id = {
            let mut arena = load_arena(&ctx.accounts.arena)?;
            require!(arena.status == LOBBY, YsenError::WrongPhase);
            if arena.entry > 0 {
                // Joining closes here, so an outsider must not choose the moment.
                let payer = ctx.accounts.payer.key();
                require!(
                    payer == arena.authority || seat_of(&arena, &payer).is_some(),
                    YsenError::NotSeated
                );
                require!(arena.seat_count >= 2, YsenError::TooFewPlayers);
                arena.requested_at = Clock::get()?.unix_timestamp;
            }
            arena.id
        };
        ctx.accounts.delegate_arena(
            &ctx.accounts.payer,
            &[b"arena", &id.to_le_bytes()],
            DelegateConfig {
                validator: Some(VALIDATOR),
                ..Default::default()
            },
        )?;
        Ok(())
    }

    pub fn join_free(
        ctx: Context<JoinFree>,
        lo_bps: i16,
        hi_bps: i16,
        tier_bps: u16,
    ) -> Result<()> {
        let mut arena = ctx.accounts.arena.load_mut()?;
        require!(arena.entry == 0, YsenError::FreeOnly);
        let owner = ctx.accounts.player.key();
        take_seat(
            &mut arena,
            owner,
            Pubkey::default(),
            lo_bps,
            hi_bps,
            tier_bps,
        )
    }

    pub fn start(ctx: Context<Start>, scenario: u8) -> Result<()> {
        let accounts = &ctx.accounts;
        let arena_key = accounts.arena.key();
        let clock = Clock::get()?;
        let mut crank_seed = [0; 32];
        let (id, bump, round, interval_slots, runs, price_source);
        {
            let arena = &mut *accounts.arena.load_mut()?;
            require!(arena.status == LOBBY, YsenError::WrongPhase);
            let paid = arena.entry > 0;
            // A recorded path is public, so it must never decide a pot.
            require!(!paid || scenario == 0, YsenError::FreeOnly);
            require!(
                arena.seat_count >= if paid { 2 } else { 1 },
                YsenError::TooFewPlayers
            );
            require!(
                seat_of(arena, &accounts.payer.key()).is_some()
                    || clock.unix_timestamp - arena.requested_at > LOBBY_SECONDS,
                YsenError::LobbyTooYoung
            );
            price_source = if scenario == 0 {
                FEED
            } else {
                let loader = accounts.scenario.as_ref().ok_or(YsenError::BadScenario)?;
                let recorded = loader.load()?;
                require!(
                    recorded.id == scenario && recorded.len >= arena.ticks_total,
                    YsenError::BadScenario
                );
                loader.key()
            };
            // Paid rounds have no house seats, so players' money always goes to a player.
            if !paid {
                for (lo_bps, hi_bps, tier_bps) in math::HOUSE {
                    let Some(seat) = arena.seats.iter_mut().find(|s| s.kind == SEAT_EMPTY) else {
                        break;
                    };
                    seat.kind = SEAT_HOUSE;
                    seat.lo_bps = lo_bps;
                    seat.hi_bps = hi_bps;
                    seat.tier_bps = tier_bps;
                    arena.seat_count += 1;
                }
            }
            crank_seed[..8].copy_from_slice(&arena.round.to_le_bytes());
            let (crank, _) = find_ephemeral_crank_pda(&arena_key.to_bytes(), &crank_seed);
            require_keys_eq!(
                accounts.crank.key(),
                Pubkey::new_from_array(crank.to_bytes()),
                ErrorCode::ConstraintSeeds
            );
            arena.status = STARTING;
            arena.scenario = scenario;
            arena.price_source = price_source;
            arena.crank = accounts.crank.key();
            arena.start_slot = clock.slot;
            arena.requested_at = clock.unix_timestamp;
            id = arena.id.to_le_bytes();
            bump = arena.bump;
            round = arena.round;
            interval_slots = arena.interval_slots;
            runs = crank_runs(arena);
        }

        hydra_cpi::create(
            &accounts.arena.to_account_info(),
            &accounts.crank.to_account_info(),
            &accounts.vault.to_account_info(),
            &accounts.magic_program.to_account_info(),
            &CreateArgs {
                seed: crank_seed,
                // `settle` cancels the crank and gets its rent back.
                authority: arena_key.to_bytes(),
                start_slot: clock.slot + interval_slots,
                interval_slots,
                remaining: runs,
                priority_tip: 0,
                cu_limit: TICK_CU,
                scheduled: &[ScheduledIx {
                    program_id: crate::ID.to_bytes(),
                    metas: &[
                        SchedMeta::writable(arena_key.to_bytes()),
                        SchedMeta::readonly(price_source.to_bytes()),
                        SchedMeta::readonly(Instructions::id().to_bytes()),
                    ],
                    data: &crate::instruction::Tick {}.data(),
                }],
            },
            &[&[b"arena", &id, &[bump]]],
        )?;

        const IDENTITY: Pubkey = program_identity_pubkey(&crate::ID);
        let mut caller_seed = arena_key.to_bytes();
        for (byte, r) in caller_seed.iter_mut().zip(round.to_le_bytes()) {
            *byte ^= r;
        }
        let ix = create_request_high_priority_scoped_randomness_ix_const(
            RequestRandomnessParams {
                // Requests on the rollup's queue are free, so a wallet with 0 SOL can be the payer.
                payer: accounts.payer.key(),
                oracle_queue: accounts.oracle_queue.key(),
                callback_program_id: crate::ID,
                callback_discriminator: crate::instruction::VrfCallback::DISCRIMINATOR.to_vec(),
                caller_seed,
                accounts_metas: Some(vec![SerializableAccountMeta {
                    pubkey: arena_key,
                    is_signer: false,
                    is_writable: true,
                }]),
                callback_args: Some(round.to_le_bytes().to_vec()),
            },
            IDENTITY,
        );
        accounts.invoke_signed_vrf(&accounts.payer.to_account_info(), &ix)?;
        Ok(())
    }

    /// Late or repeated answers are ignored.
    pub fn vrf_callback(ctx: Context<VrfCallback>, randomness: [u8; 32], round: u64) -> Result<()> {
        let mut arena = ctx.accounts.arena.load_mut()?;
        if arena.status == STARTING && arena.round == round {
            arena.seed = randomness;
            arena.status = LIVE;
        }
        Ok(())
    }

    /// One scored tick. Only the arena's own crank can call it. A run that cannot be
    /// scored succeeds without counting, because a failed run would stall the crank.
    pub fn tick(ctx: Context<Tick>) -> Result<()> {
        let mut arena = ctx.accounts.arena.load_mut()?;
        require_hydra_crank(&ctx.accounts.instructions_sysvar, &arena.crank, 0)?;
        if arena.status != LIVE || arena.tick_count >= arena.ticks_total {
            return Ok(());
        }
        if let Some(price) = read_price(&ctx.accounts.price_source, &arena)? {
            score_tick(&mut arena, price);
        }
        Ok(())
    }

    /// New range around the last scored price; the owner or their session signs.
    pub fn rebalance(ctx: Context<Rebalance>, lo_bps: i16, hi_bps: i16) -> Result<()> {
        let arena = &mut *ctx.accounts.arena.load_mut()?;
        require!(
            arena.status == LIVE && arena.tick_count > 0 && arena.tick_count < arena.ticks_total,
            YsenError::WrongPhase
        );
        check_range(lo_bps, hi_bps)?;
        let i = seat_of(arena, &ctx.accounts.signer.key()).ok_or(YsenError::NotSeated)?;
        let p = arena.last_price;
        let seat = &mut arena.seats[i];
        require!(seat.rebalance_tick == 0, YsenError::AlreadyRebalanced);
        let (lo, hi) = math::range(p, lo_bps, hi_bps);
        let liquidity = math::liq(p, lo, hi);
        seat.cost = math::rebalance_cost(seat.liquidity, seat.lo, seat.hi, liquidity, lo, hi, p);
        seat.prev_lo = seat.lo;
        seat.prev_hi = seat.hi;
        seat.prev_liquidity = seat.liquidity;
        seat.lo = lo;
        seat.hi = hi;
        seat.liquidity = liquidity;
        seat.rebalance_tick = arena.tick_count;
        Ok(())
    }

    /// Ends the round: finished once every tick is scored, void when it is overdue.
    pub fn settle(ctx: Context<Settle>) -> Result<()> {
        let accounts = &ctx.accounts;
        let arena_info = accounts.arena.to_account_info();
        let clock = Clock::get()?;
        let (id, bump, round, entry, mint, winner);
        {
            let arena = &mut *load_arena(&accounts.arena)?;
            let running = arena.status == STARTING || arena.status == LIVE;
            let done = arena.status == LIVE && arena.tick_count == arena.ticks_total;
            let deadline =
                arena.start_slot + crank_runs(arena) * arena.interval_slots + OVERDUE_SLOTS;
            // A paid lobby is frozen once delegated, so entries need a way out if nobody starts.
            let abandoned = arena.status == LOBBY
                && arena.entry > 0
                && clock.unix_timestamp - arena.requested_at > 2 * LOBBY_SECONDS;
            require!(
                done || (running && clock.slot > deadline) || abandoned,
                YsenError::NotOver
            );

            let mut result = RoundResult::zeroed();
            result.round = arena.round;
            result.ticks = arena.tick_count;
            result.scenario = arena.scenario;
            result.status = VOID;
            if done {
                result.status = FINISHED;
                // Strictly greater, so a tie goes to the lower seat.
                let mut best: Option<usize> = None;
                for (i, seat) in arena.seats.iter().enumerate() {
                    if seat.kind != SEAT_EMPTY
                        && best.is_none_or(|b| seat.score > arena.seats[b].score)
                    {
                        best = Some(i);
                    }
                }
                let i = best.ok_or(YsenError::TooFewPlayers)?;
                let seat = &arena.seats[i];
                result.winner = seat.owner;
                result.winner_seat = i as u8;
                result.winner_kind = seat.kind;
                result.score = seat.score;
                result.lo = seat.lo;
                result.hi = seat.hi;
                result.tier_bps = seat.tier_bps;
            }
            arena.status = result.status;
            arena.history[arena.round as usize % HISTORY] = result;

            if let Some(crank) = &accounts.crank {
                require_keys_eq!(crank.key(), arena.crank, ErrorCode::ConstraintAddress);
            }
            id = arena.id.to_le_bytes();
            bump = [arena.bump];
            round = arena.round;
            entry = arena.entry;
            mint = arena.mint;
            winner = (result.winner_kind == SEAT_PLAYER).then_some(result.winner);
        }
        let seeds: &[&[&[u8]]] = &[&[b"arena", &id, &bump]];

        // Hydra may already have closed the crank.
        if let Some(crank) = &accounts.crank {
            if crank.owner == &HYDRA {
                hydra_cpi::cancel(
                    &arena_info,
                    crank,
                    &arena_info,
                    &accounts.vault,
                    &accounts.magic_program.to_account_info(),
                    seeds,
                )?;
            }
        }

        let paid = entry > 0;
        // Free rounds reach Solana only when there is a Crown to mint and the arena can
        // afford it. Otherwise play goes on and the next commit carries the history.
        if !paid {
            let spare = arena_info
                .lamports()
                .saturating_sub(Rent::get()?.minimum_balance(arena_info.data_len()));
            if winner.is_none() || spare < COMMIT_COST {
                return Ok(());
            }
        }

        let actions = winner.map(|winner| {
            let arena_key = arena_info.key();
            let optional = |key: Pubkey| if paid { key } else { crate::ID };
            let meta = |pubkey: Pubkey, is_writable| ShortAccountMeta {
                pubkey: pubkey.to_bytes().into(),
                is_writable,
            };
            let crown = Pubkey::find_program_address(
                &[b"crown", arena_key.as_ref(), &round.to_le_bytes()],
                &crate::ID,
            )
            .0;
            CallHandler {
                destination_program: crate::ID,
                // `Award` up to `source_program`; the delegation program appends the rest.
                accounts: vec![
                    meta(arena_key, false),
                    meta(winner, false),
                    meta(crown, true),
                    meta(metaplex::CORE_ID, false),
                    meta(System::id(), false),
                    meta(
                        optional(get_associated_token_address(&arena_key, &mint)),
                        paid,
                    ),
                    meta(optional(get_associated_token_address(&winner, &mint)), paid),
                    meta(optional(Token::id()), false),
                ],
                args: ActionArgs::new(crate::instruction::Award { round }.data()),
                escrow_authority: arena_info.clone(),
                compute_units: AWARD_CU,
            }
        });
        let bundle = MagicIntentBundleBuilder::new(
            arena_info.clone(),
            accounts.magic_context.to_account_info(),
            accounts.magic_program.to_account_info(),
        )
        .magic_fee_vault(accounts.fee_vault.to_account_info());
        if paid {
            bundle
                .commit_and_undelegate(&[arena_info])
                .add_post_commit_actions(actions)
                .build_and_invoke_signed(seeds)?;
        } else {
            bundle
                .commit(&[arena_info])
                .add_post_commit_actions(actions)
                .build_and_invoke_signed(seeds)?;
        }
        Ok(())
    }

    /// Reopens a free arena. The history stays.
    pub fn next_round(ctx: Context<NextRound>) -> Result<()> {
        let arena = &mut *ctx.accounts.arena.load_mut()?;
        require!(arena.entry == 0, YsenError::FreeOnly);
        require!(
            arena.status == FINISHED || arena.status == VOID,
            YsenError::WrongPhase
        );
        arena.round += 1;
        arena.status = LOBBY;
        arena.price_source = Pubkey::default();
        arena.crank = Pubkey::default();
        arena.seed = [0; 32];
        arena.start_slot = 0;
        arena.requested_at = 0;
        arena.entry_price = 0;
        arena.last_price = 0;
        arena.bench_liquidity = 0;
        arena.bench_fees = 0;
        arena.bench_lvr = 0;
        arena.tier_ref = [0; 3];
        arena.tick_count = 0;
        arena.scenario = 0;
        arena.seat_count = 0;
        arena.seats.fill(Seat::zeroed());
        arena.path.fill(0);
        Ok(())
    }

    /// Pays the pot and mints the Crown to the recorded winner. Runs as the Magic Action
    /// after `settle`; anyone can send it again, and it does only what is still missing.
    pub fn award(ctx: Context<Award>, round: u64) -> Result<()> {
        let accounts = &ctx.accounts;
        let arena_info = accounts.arena.to_account_info();
        let (id, bump, entry, result) = read_committed(&arena_info, round)?;
        require!(result.status == FINISHED, YsenError::NoSuchRound);
        if result.winner_kind != SEAT_PLAYER {
            return Ok(());
        }
        require_keys_eq!(accounts.winner.key(), result.winner, YsenError::WrongPlayer);

        if entry > 0 {
            let (Some(vault), Some(winner_token), Some(token_program)) = (
                &accounts.vault,
                &accounts.winner_token,
                &accounts.token_program,
            ) else {
                return err!(ErrorCode::AccountNotEnoughKeys);
            };
            require_keys_eq!(winner_token.owner, result.winner, YsenError::WrongPlayer);
            // The vault serves one round, so its whole balance is the pot.
            if vault.amount > 0 {
                pay_from_vault(
                    token_program,
                    vault,
                    winner_token,
                    &arena_info,
                    id,
                    bump,
                    vault.amount,
                )?;
            }
        }

        let crown = accounts.crown.to_account_info();
        if crown.owner != &System::id() {
            return Ok(());
        }
        let payer = accounts.payer.to_account_info();
        let system_program = accounts.system_program.to_account_info();
        let arena_key = arena_info.key();
        let round = round.to_le_bytes();
        let seeds: &[&[u8]] = &[b"crown", arena_key.as_ref(), &round, &[ctx.bumps.crown]];
        if crown.lamports() > 0 {
            metaplex::sweep(&crown, &payer, &system_program, seeds)?;
        }
        metaplex::mint_crown(
            &accounts.core_program,
            &crown,
            &payer,
            &accounts.winner,
            &arena_info,
            &system_program,
            &result,
            seeds,
        )
    }

    /// Returns a void round's entry to the player in `seat`; anyone can send it.
    pub fn refund(ctx: Context<Refund>, seat: u8) -> Result<()> {
        let accounts = &ctx.accounts;
        let (id, bump, entry) = {
            let mut arena = accounts.arena.load_mut()?;
            require!(
                arena.entry > 0 && arena.status == VOID,
                YsenError::WrongPhase
            );
            let s = arena
                .seats
                .get_mut(seat as usize)
                .filter(|s| s.kind == SEAT_PLAYER)
                .ok_or(YsenError::NotSeated)?;
            require_keys_eq!(accounts.player_token.owner, s.owner, YsenError::WrongPlayer);
            *s = Seat::zeroed();
            arena.seat_count -= 1;
            (arena.id, arena.bump, arena.entry)
        };
        pay_from_vault(
            &accounts.token_program,
            &accounts.vault,
            &accounts.player_token,
            &accounts.arena.to_account_info(),
            id,
            bump,
            entry,
        )
    }
}

/// `AccountLoader` for the instructions that give the arena away.
fn load_arena<'a>(info: &'a AccountInfo) -> Result<RefMut<'a, Arena>> {
    require_keys_eq!(*info.owner, crate::ID, YsenError::BadArenaAccount);
    let data = info.try_borrow_mut_data()?;
    require!(
        data.len() == ARENA_SIZE && data.starts_with(Arena::DISCRIMINATOR),
        YsenError::BadArenaAccount
    );
    Ok(RefMut::map(data, |data| {
        bytemuck::from_bytes_mut(&mut data[8..])
    }))
}

fn test_mint() -> Pubkey {
    Pubkey::find_program_address(&[b"mint"], &crate::ID).0
}

/// Runs scheduled for a round: spares cover the VRF wait and stale prices.
fn crank_runs(arena: &Arena) -> u64 {
    arena.ticks_total as u64 * 5 / 4 + 50
}

fn check_range(lo_bps: i16, hi_bps: i16) -> Result<()> {
    require!(
        lo_bps >= -5_000 && hi_bps <= 5_000 && hi_bps as i32 - lo_bps as i32 >= 10,
        YsenError::BadRange
    );
    Ok(())
}

/// The seat this key owns, else the one it is the session of. Owners come first so
/// that nobody can capture a player by naming the player's key as their own session.
fn seat_of(arena: &Arena, key: &Pubkey) -> Option<usize> {
    let find = |of: fn(&Seat) -> &Pubkey| {
        arena
            .seats
            .iter()
            .position(|s| s.kind == SEAT_PLAYER && of(s) == key)
    };
    find(|s| &s.owner).or_else(|| find(|s| &s.session))
}

fn take_seat(
    arena: &mut Arena,
    owner: Pubkey,
    session: Pubkey,
    lo_bps: i16,
    hi_bps: i16,
    tier_bps: u16,
) -> Result<()> {
    require!(arena.status == LOBBY, YsenError::WrongPhase);
    check_range(lo_bps, hi_bps)?;
    require!(math::TIERS.contains(&tier_bps), YsenError::BadTier);
    require!(
        !arena.seats.iter().any(|s| s.kind == SEAT_PLAYER
            && (s.owner == owner || (session != Pubkey::default() && s.session == session))),
        YsenError::Duplicate
    );
    if arena.seat_count == 0 {
        arena.requested_at = Clock::get()?.unix_timestamp;
    }
    let seat = arena
        .seats
        .iter_mut()
        .find(|s| s.kind == SEAT_EMPTY)
        .ok_or(YsenError::Full)?;
    seat.kind = SEAT_PLAYER;
    seat.owner = owner;
    seat.session = session;
    seat.lo_bps = lo_bps;
    seat.hi_bps = hi_bps;
    seat.tier_bps = tier_bps;
    arena.seat_count += 1;
    Ok(())
}

fn pay_from_vault<'info>(
    token_program: &Program<'info, Token>,
    vault: &Account<'info, TokenAccount>,
    to: &Account<'info, TokenAccount>,
    arena: &AccountInfo<'info>,
    id: u64,
    bump: u8,
    amount: u64,
) -> Result<()> {
    token::transfer(
        CpiContext::new_with_signer(
            token_program.key(),
            token::Transfer {
                from: vault.to_account_info(),
                to: to.to_account_info(),
                authority: arena.clone(),
            },
            &[&[b"arena", &id.to_le_bytes(), &[bump]]],
        ),
        amount,
    )
}

/// The price for the next tick, or None if there is no usable one right now.
fn read_price(source: &AccountInfo, arena: &Arena) -> Result<Option<u64>> {
    require_keys_eq!(
        source.key(),
        arena.price_source,
        ErrorCode::ConstraintAddress
    );
    let data = source.try_borrow_data()?;
    let price = if arena.scenario > 0 {
        let at = 8 + std::mem::offset_of!(Scenario, prices) + 8 * arena.tick_count as usize;
        u64::from_le_bytes(data[at..at + 8].try_into().unwrap())
    } else {
        // i64 price at 73, i32 decimals at 89, i64 publish time in seconds at 93.
        if source.owner != &FEED_OWNER || data.len() < 101 || data[89..93] != 8i32.to_le_bytes() {
            return Ok(None);
        }
        let published = i64::from_le_bytes(data[93..101].try_into().unwrap());
        if Clock::get()?.unix_timestamp.saturating_sub(published) > MAX_PRICE_AGE {
            return Ok(None);
        }
        // A negative price becomes huge and fails the bounds below.
        u64::from_le_bytes(data[73..81].try_into().unwrap())
    };
    let p0 = arena.entry_price;
    let usable = if p0 == 0 {
        PRICES.contains(&price)
    } else {
        // A tenfold move within a round is a broken feed, and could overflow the totals.
        (p0 / 10..=p0 * 10).contains(&price)
    };
    Ok(usable.then_some(price))
}

/// The first price opens the positions; every later one is scored.
fn score_tick(arena: &mut Arena, cur: u64) {
    let t = arena.tick_count;
    if t == 0 {
        arena.entry_price = cur;
        arena.bench_liquidity = math::bench_liq(cur);
        arena.tier_ref = [cur; 3];
        for seat in arena.seats.iter_mut().filter(|s| s.kind != SEAT_EMPTY) {
            (seat.lo, seat.hi) = math::range(cur, seat.lo_bps, seat.hi_bps);
            seat.liquidity = math::liq(cur, seat.lo, seat.hi);
        }
    } else {
        let prev = arena.last_price;
        let bench = arena.bench_liquidity;
        let flow = math::flow(&arena.seed, t as u32, cur, &mut arena.tier_ref);
        let active = |s: &Seat| s.kind != SEAT_EMPTY && s.lo <= cur && cur <= s.hi;
        let depth = arena
            .seats
            .iter()
            .filter(|s| active(s))
            .map(|s| s.liquidity as u128)
            .sum::<u128>()
            + (1 + math::EXT_DEPTH as u128) * bench as u128;
        arena.bench_lvr += math::lvr(bench, prev, cur, None);
        arena.bench_fees += math::share(flow.fee[1], bench, depth);
        let passive = arena.bench_fees - arena.bench_lvr;
        for seat in arena.seats.iter_mut().filter(|s| s.kind != SEAT_EMPTY) {
            seat.lvr += math::lvr(seat.liquidity, prev, cur, Some((seat.lo, seat.hi)));
            if active(seat) {
                let tier = math::TIERS
                    .iter()
                    .position(|t| *t == seat.tier_bps)
                    .unwrap();
                seat.fees += math::share(flow.fee[tier], seat.liquidity, depth);
            }
            seat.score = seat.fees - seat.lvr - seat.cost - passive;
        }
    }
    arena.path[t as usize] = cur;
    arena.last_price = cur;
    arena.tick_count = t + 1;
}

/// Reads a round's result on Solana. While the arena is delegated the delegation program
/// owns it and holds the last committed state, so check the address instead of the owner alone.
fn read_committed(info: &AccountInfo, round: u64) -> Result<(u64, u8, u64, RoundResult)> {
    require!(
        info.owner == &crate::ID || info.owner == &DELEGATION_PROGRAM_ID,
        YsenError::BadArenaAccount
    );
    let data = info.try_borrow_data()?;
    require!(
        data.len() == ARENA_SIZE && data.starts_with(Arena::DISCRIMINATOR),
        YsenError::BadArenaAccount
    );
    let arena: &Arena = bytemuck::from_bytes(&data[8..]);
    let address = Pubkey::create_program_address(
        &[b"arena", &arena.id.to_le_bytes(), &[arena.bump]],
        &crate::ID,
    );
    require!(address == Ok(info.key()), YsenError::BadArenaAccount);
    let result = arena.history[round as usize % HISTORY];
    require!(round > 0 && result.round == round, YsenError::NoSuchRound);
    Ok((arena.id, arena.bump, arena.entry, result))
}

#[derive(Accounts)]
#[instruction(id: u64)]
pub struct CreateArena<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        init,
        payer = authority,
        space = ARENA_SIZE,
        seeds = [b"arena", id.to_le_bytes().as_ref()],
        bump
    )]
    pub arena: AccountLoader<'info, Arena>,
    /// CHECK: the arena's Magic Action escrow; pays for Crowns.
    #[account(mut, address = ephemeral_balance_pda_from_payer(&arena.key(), ESCROW_INDEX))]
    pub escrow: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(id: u8)]
pub struct CreateScenario<'info> {
    /// Only the program's upgrade authority publishes replays.
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        init,
        payer = authority,
        space = 8 + std::mem::size_of::<Scenario>(),
        seeds = [b"scenario", id.to_le_bytes().as_ref()],
        bump
    )]
    pub scenario: AccountLoader<'info, Scenario>,
    #[account(constraint = program.programdata_address()? == Some(program_data.key()))]
    pub program: Program<'info, crate::program::Ysen>,
    #[account(constraint = program_data.upgrade_authority_address == Some(authority.key()))]
    pub program_data: Account<'info, ProgramData>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct WriteScenario<'info> {
    pub authority: Signer<'info>,
    #[account(mut, has_one = authority)]
    pub scenario: AccountLoader<'info, Scenario>,
}

#[derive(Accounts)]
pub struct InitTestMint<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(
        init,
        payer = payer,
        seeds = [b"mint"],
        bump,
        mint::decimals = 6,
        mint::authority = mint
    )]
    pub mint: Account<'info, Mint>,
    /// CHECK: the token metadata program checks the address and creates it.
    #[account(mut)]
    pub metadata: UncheckedAccount<'info>,
    /// CHECK: fixed address.
    #[account(address = metaplex::TOKEN_METADATA_ID)]
    pub token_metadata_program: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Faucet<'info> {
    #[account(mut, seeds = [b"mint"], bump)]
    pub mint: Account<'info, Mint>,
    #[account(mut)]
    pub user_token: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Join<'info> {
    pub player: Signer<'info>,
    #[account(mut)]
    pub arena: AccountLoader<'info, Arena>,
    #[account(mut)]
    pub player_token: Account<'info, TokenAccount>,
    /// The arena's associated token account; whoever creates the arena creates it.
    #[account(mut, associated_token::mint = arena.load()?.mint, associated_token::authority = arena)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Leave<'info> {
    pub player: Signer<'info>,
    #[account(mut)]
    pub arena: AccountLoader<'info, Arena>,
    #[account(mut)]
    pub player_token: Account<'info, TokenAccount>,
    #[account(mut, token::authority = arena)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[delegate]
#[derive(Accounts)]
pub struct DelegateArena<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    /// CHECK: loaded as an `Arena` in the handler.
    #[account(mut, del)]
    pub arena: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct JoinFree<'info> {
    pub player: Signer<'info>,
    #[account(mut)]
    pub arena: AccountLoader<'info, Arena>,
}

#[vrf]
#[derive(Accounts)]
pub struct Start<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    /// Pays the crank's rent.
    #[account(mut)]
    pub arena: AccountLoader<'info, Arena>,
    pub scenario: Option<AccountLoader<'info, Scenario>>,
    /// CHECK: Hydra crank [b"crank", arena, round as 32 LE bytes], checked in the handler.
    #[account(mut)]
    pub crank: UncheckedAccount<'info>,
    /// CHECK: holds the rent of rollup-only accounts.
    #[account(mut, address = EPHEMERAL_VAULT_ID)]
    pub vault: UncheckedAccount<'info>,
    /// CHECK: fixed address.
    #[account(address = MAGIC_PROGRAM_ID)]
    pub magic_program: UncheckedAccount<'info>,
    /// CHECK: fixed address.
    #[account(address = HYDRA)]
    pub hydra_program: UncheckedAccount<'info>,
    /// CHECK: fixed, because another queue could have another oracle.
    #[account(mut, address = DEFAULT_EPHEMERAL_QUEUE)]
    pub oracle_queue: UncheckedAccount<'info>,
}

#[vrf_callback]
#[derive(Accounts)]
pub struct VrfCallback<'info> {
    #[account(mut)]
    pub arena: AccountLoader<'info, Arena>,
}

#[derive(Accounts)]
pub struct Tick<'info> {
    #[account(mut)]
    pub arena: AccountLoader<'info, Arena>,
    /// CHECK: must be the arena's `price_source`.
    pub price_source: UncheckedAccount<'info>,
    /// CHECK: proves the arena's crank is the caller.
    #[account(address = Instructions::id())]
    pub instructions_sysvar: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct Rebalance<'info> {
    pub signer: Signer<'info>,
    #[account(mut)]
    pub arena: AccountLoader<'info, Arena>,
}

#[commit]
#[derive(Accounts)]
pub struct Settle<'info> {
    /// CHECK: loaded as an `Arena` in the handler. Unchecked because Anchor must not
    /// write to it on exit, after a paid arena has left this program.
    #[account(mut)]
    pub arena: UncheckedAccount<'info>,
    /// CHECK: the arena's crank, checked in the handler. Omit it if the round never started.
    #[account(mut)]
    pub crank: Option<UncheckedAccount<'info>>,
    /// CHECK: holds the rent of rollup-only accounts.
    #[account(mut, address = EPHEMERAL_VAULT_ID)]
    pub vault: UncheckedAccount<'info>,
    /// CHECK: fixed address.
    #[account(address = HYDRA)]
    pub hydra_program: UncheckedAccount<'info>,
    /// CHECK: the validator's commit fee vault.
    #[account(
        mut,
        seeds = [b"magic-fee-vault", VALIDATOR.as_ref()],
        bump,
        seeds::program = DELEGATION_PROGRAM_ID
    )]
    pub fee_vault: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct NextRound<'info> {
    #[account(mut)]
    pub arena: AccountLoader<'info, Arena>,
}

/// The delegation program appends the last three accounts when it runs this as a Magic Action.
#[derive(Accounts)]
#[instruction(round: u64)]
pub struct Award<'info> {
    /// CHECK: authenticated in the handler; its owner depends on delegation.
    pub arena: UncheckedAccount<'info>,
    /// CHECK: must be the recorded winner.
    pub winner: UncheckedAccount<'info>,
    /// CHECK: Metaplex Core asset, created here once per round.
    #[account(mut, seeds = [b"crown", arena.key().as_ref(), round.to_le_bytes().as_ref()], bump)]
    pub crown: UncheckedAccount<'info>,
    /// CHECK: fixed address.
    #[account(address = metaplex::CORE_ID)]
    pub core_program: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
    /// Paid arenas only, like the next two.
    #[account(mut, token::authority = arena)]
    pub vault: Option<Account<'info, TokenAccount>>,
    #[account(mut)]
    pub winner_token: Option<Account<'info, TokenAccount>>,
    pub token_program: Option<Program<'info, Token>>,
    /// CHECK: unused; the program that scheduled the action.
    pub source_program: UncheckedAccount<'info>,
    /// CHECK: unused; anyone may award.
    pub escrow_auth: UncheckedAccount<'info>,
    /// The arena's escrow in a Magic Action, or whoever retries.
    #[account(mut)]
    pub payer: Signer<'info>,
}

#[derive(Accounts)]
pub struct Refund<'info> {
    #[account(mut)]
    pub arena: AccountLoader<'info, Arena>,
    #[account(mut)]
    pub player_token: Account<'info, TokenAccount>,
    #[account(mut, token::authority = arena)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}
