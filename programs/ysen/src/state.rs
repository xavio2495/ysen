use anchor_lang::prelude::*;

pub const MAX_SEATS: usize = 6;
pub const MAX_TICKS: usize = 450;
pub const HISTORY: usize = 8;

pub const LOBBY: u8 = 0;
/// VRF requested and crank scheduled; ticks are no-ops until the seed lands.
pub const STARTING: u8 = 1;
pub const LIVE: u8 = 2;
pub const FINISHED: u8 = 3;
/// The round could not complete; paid entries are refundable.
pub const VOID: u8 = 4;

pub const SEAT_EMPTY: u8 = 0;
pub const SEAT_PLAYER: u8 = 1;
pub const SEAT_HOUSE: u8 = 2;

/// Prices are USD * 1e8. Money is in units of 1e-15 of a seat's entry value.
#[zero_copy]
#[repr(C)]
pub struct Seat {
    pub owner: Pubkey,
    /// May act for the owner in this arena, this round only.
    pub session: Pubkey,
    pub lo: u64,
    pub hi: u64,
    pub liquidity: u64,
    /// Range before the rebalance, kept so any tick can be recomputed.
    pub prev_lo: u64,
    pub prev_hi: u64,
    pub prev_liquidity: u64,
    pub fees: i64,
    pub lvr: i64,
    pub cost: i64,
    /// (fees - lvr - cost) - (bench_fees - bench_lvr)
    pub score: i64,
    /// Range relative to the entry price, in bps.
    pub lo_bps: i16,
    pub hi_bps: i16,
    pub tier_bps: u16,
    /// First tick scored with the new range; 0 = never rebalanced.
    pub rebalance_tick: u16,
    pub kind: u8,
    pub _pad: [u8; 7],
}

/// A finished round. `award` reads it on the base layer.
#[zero_copy]
#[repr(C)]
pub struct RoundResult {
    pub winner: Pubkey,
    pub round: u64,
    pub score: i64,
    pub lo: u64,
    pub hi: u64,
    pub ticks: u16,
    pub tier_bps: u16,
    pub winner_seat: u8,
    pub winner_kind: u8,
    pub scenario: u8,
    pub status: u8,
}

/// Seeds: [b"arena", id.to_le_bytes()]
#[account(zero_copy)]
#[repr(C)]
pub struct Arena {
    pub id: u64,
    pub round: u64,
    pub authority: Pubkey,
    /// Pot mint; default for free arenas.
    pub mint: Pubkey,
    pub entry: u64,
    /// Account `tick` reads this round: the oracle feed or a Scenario.
    pub price_source: Pubkey,
    pub crank: Pubkey,
    pub seed: [u8; 32],
    pub start_slot: u64,
    /// Unix time the lobby clock started (first seat, or delegation when paid), then of the start request.
    pub requested_at: i64,
    pub entry_price: u64,
    pub last_price: u64,
    pub bench_liquidity: u64,
    pub bench_fees: i64,
    pub bench_lvr: i64,
    /// Last price each fee tier's pool was arbitraged to.
    pub tier_ref: [u64; 3],
    pub interval_slots: u64,
    pub ticks_total: u16,
    /// Prices stored so far; path[0] is the entry price.
    pub tick_count: u16,
    pub status: u8,
    /// 0 = live oracle, otherwise the Scenario id.
    pub scenario: u8,
    pub seat_count: u8,
    pub bump: u8,
    pub seats: [Seat; MAX_SEATS],
    pub history: [RoundResult; HISTORY],
    pub path: [u64; MAX_TICKS],
}

/// Recorded real price path. Seeds: [b"scenario", &[id]]
#[account(zero_copy)]
#[repr(C)]
pub struct Scenario {
    pub authority: Pubkey,
    pub len: u16,
    pub id: u8,
    pub bump: u8,
    pub _pad: [u8; 4],
    /// Unix seconds of the first sample.
    pub recorded_at: i64,
    pub name: [u8; 32],
    pub prices: [u64; MAX_TICKS],
}
