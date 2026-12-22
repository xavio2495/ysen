//! Integer scoring maths. Its twin is packages/scorer; golden.json keeps the two bit-exact.
//! Prices are USD * 1e8. Money is in units of 1e-15 of a seat's entry value.
use ephemeral_rollups_sdk::dlp_api::solana_program::hash::hashv;

// Calibrated constants: change them together with packages/scorer/src/index.ts.
/// Entry value of every seat and of the benchmark.
pub const V: u64 = 1_000_000_000_000_000;
pub const TIERS: [u16; 3] = [5, 30, 100];
/// Mean noise volume per tick.
pub const NOISE: u64 = 5_000_000_000_000;
/// Share of the noise volume each tier attracts, in bps.
pub const NOISE_WEIGHT: [u64; 3] = [10_000, 2_600, 900];
/// Out of 256.
pub const WHALE_ODDS: u8 = 4;
pub const WHALE_MULT: u64 = 12;
/// Arbitrage volume per unit of log price gap.
pub const SNIPER: u64 = 800_000_000_000_000_000;
/// Passive liquidity besides the seats, in multiples of the benchmark's.
pub const EXT_DEPTH: u64 = 4_000;
pub const REBALANCE_BPS: u64 = 1;
/// Tight Tina, Wide Walt, Sniper Tax as (lo_bps, hi_bps, tier_bps).
pub const HOUSE: [(i16, i16, u16); 3] = [(-8, 8, 5), (-40, 40, 30), (-12, 12, 100)];

const PRICE: u128 = 100_000_000;
const BPS: u128 = 10_000;

fn to_u64(x: u128) -> u64 {
    x.try_into().unwrap()
}

fn to_i64(x: u128) -> i64 {
    x.try_into().unwrap()
}

/// Square root of a price, Q32.
pub fn sq(p: u64) -> u64 {
    to_u64((((p as u128) << 64) / PRICE).isqrt())
}

pub fn range(p0: u64, lo_bps: i16, hi_bps: i16) -> (u64, u64) {
    let at = |bps: i16| to_u64(p0 as u128 * (10_000 + bps as i32) as u128 / BPS);
    (at(lo_bps), at(hi_bps))
}

/// Liquidity that V buys at price p in [lo, hi].
pub fn liq(p: u64, lo: u64, hi: u64) -> u64 {
    let (sc, sl, sh) = (sq(p.clamp(lo, hi)) as u128, sq(lo) as u128, sq(hi) as u128);
    let pq = ((p as u128) << 32) / PRICE;
    let den = ((pq * (sh - sc)) << 32) / (sc * sh) + (sc - sl);
    to_u64(((V as u128) << 32) / den)
}

/// Liquidity of the passive full-range benchmark.
pub fn bench_liq(p: u64) -> u64 {
    to_u64(((V as u128) << 32) / (2 * sq(p) as u128))
}

/// Log distance between two prices, Q48.
fn gap(a: u64, b: u64) -> u128 {
    ((a.abs_diff(b) as u128) << 49) / (a as u128 + b as u128)
}

/// Loss-versus-rebalancing of one tick, rounded up: L * sqrt(P) * r^2 / 4. No bounds = benchmark.
pub fn lvr(l: u64, prev: u64, cur: u64, bounds: Option<(u64, u64)>) -> i64 {
    let (a, b) = match bounds {
        Some((lo, hi)) => (prev.clamp(lo, hi), cur.clamp(lo, hi)),
        None => (prev, cur),
    };
    if a == b {
        return 0;
    }
    let r = gap(a, b);
    let r2 = (r * r) >> 32;
    let x = (l as u128 * sq(b) as u128) >> 32;
    to_i64((x * r2).div_ceil(1 << 66))
}

/// Base-asset amount held by a position at price p.
fn base(l: u64, lo: u64, hi: u64, p: u64) -> u128 {
    let (sc, sh) = (sq(p.clamp(lo, hi)) as u128, sq(hi) as u128);
    ((l as u128 * (sh - sc)) << 32) / (sc * sh)
}

/// Cost of trading from one position into another at price p, rounded up.
pub fn rebalance_cost(l_old: u64, lo: u64, hi: u64, l_new: u64, lo2: u64, hi2: u64, p: u64) -> i64 {
    let traded = base(l_new, lo2, hi2, p).abs_diff(base(l_old, lo, hi, p)) * p as u128 / PRICE;
    to_i64((traded * REBALANCE_BPS as u128).div_ceil(BPS))
}

pub struct Flow {
    /// Fees paid to each tier's pool this tick.
    pub fee: [u64; 3],
}

/// Order flow of tick t >= 1. Moves `tier_ref` where snipers closed the gap.
pub fn flow(seed: &[u8; 32], tick: u32, cur: u64, tier_ref: &mut [u64; 3]) -> Flow {
    let h = hashv(&[seed, &tick.to_le_bytes(), &cur.to_le_bytes()]).to_bytes();
    let u = u32::from_le_bytes([h[0], h[1], h[2], h[3]]);
    let mut noise = NOISE as u128 / 2 + ((NOISE as u128 * u as u128) >> 32);
    if h[4] < WHALE_ODDS {
        noise *= WHALE_MULT as u128;
    }
    let mut fee = [0; 3];
    for i in 0..3 {
        let tier = TIERS[i] as u128;
        let mut vol = noise * NOISE_WEIGHT[i] as u128 / BPS;
        let g = gap(cur, tier_ref[i]);
        if g > (tier << 48) / BPS {
            vol += (SNIPER as u128 * g) >> 48;
            tier_ref[i] = cur;
        }
        fee[i] = to_u64(vol * tier / BPS);
    }
    Flow { fee }
}

/// A position's part of its tier's fee.
/// depth = active seats' liquidity + (1 + EXT_DEPTH) * benchmark liquidity.
pub fn share(fee: u64, l: u64, depth: u128) -> i64 {
    to_i64(fee as u128 * l as u128 / depth)
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Seat {
        bounds: (u64, u64),
        l: u64,
        tier: u16,
        fees: i64,
        lvr: i64,
        cost: i64,
    }

    /// Replays the TypeScript scorer's rounds; every number of every tick must match.
    #[test]
    fn matches_golden_vectors() {
        let json = include_str!("../../../packages/scorer/golden.json");
        let mut ints = json
            .split(|c: char| !c.is_ascii_digit() && c != '-')
            .filter_map(|t| t.parse::<i64>().ok());
        let mut next = || ints.next().unwrap();

        let mut constants = vec![V, NOISE];
        constants.extend(NOISE_WEIGHT);
        constants.extend([
            WHALE_ODDS as u64,
            WHALE_MULT,
            SNIPER,
            EXT_DEPTH,
            REBALANCE_BPS,
        ]);
        constants.extend(TIERS.map(u64::from));
        for c in constants {
            assert_eq!(next(), c as i64, "constants differ");
        }
        for (lo, hi, tier) in HOUSE {
            assert_eq!(
                (next(), next(), next()),
                (lo as i64, hi as i64, tier as i64)
            );
        }

        for round in 0..5 {
            let seed: [u8; 32] = core::array::from_fn(|_| next() as u8);
            let strategies: Vec<_> = (0..next())
                .map(|_| (next() as i16, next() as i16, next() as u16))
                .collect();
            let moves: Vec<_> = (0..next())
                .map(|_| (next(), next() as usize, next() as i16, next() as i16))
                .collect();
            let path: Vec<u64> = (0..next()).map(|_| next() as u64).collect();

            let p0 = path[0];
            let bench = bench_liq(p0);
            let (mut bench_fees, mut bench_lvr) = (0, 0);
            let mut tier_ref = [p0; 3];
            let mut seats: Vec<Seat> = strategies
                .iter()
                .map(|&(lo, hi, tier)| {
                    let bounds = range(p0, lo, hi);
                    Seat {
                        bounds,
                        l: liq(p0, bounds.0, bounds.1),
                        tier,
                        fees: 0,
                        lvr: 0,
                        cost: 0,
                    }
                })
                .collect();

            for t in 1..path.len() {
                let (prev, cur) = (path[t - 1], path[t]);
                for &(_, i, lo, hi) in moves.iter().filter(|m| m.0 == t as i64) {
                    let s = &mut seats[i];
                    let new = range(prev, lo, hi);
                    let l = liq(prev, new.0, new.1);
                    s.cost += rebalance_cost(s.l, s.bounds.0, s.bounds.1, l, new.0, new.1, prev);
                    (s.bounds, s.l) = (new, l);
                }
                let fee = flow(&seed, t as u32, cur, &mut tier_ref).fee;
                let active = |s: &Seat| s.bounds.0 <= cur && cur <= s.bounds.1;
                let depth = seats
                    .iter()
                    .filter(|s| active(s))
                    .map(|s| s.l as u128)
                    .sum::<u128>()
                    + (1 + EXT_DEPTH) as u128 * bench as u128;
                bench_fees += share(fee[1], bench, depth);
                bench_lvr += lvr(bench, prev, cur, None);

                let at = format!("round {round} tick {t}");
                assert_eq!(fee.map(|f| f as i64), [next(), next(), next()], "{at}");
                assert_eq!((bench_fees, bench_lvr), (next(), next()), "{at}");
                for s in &mut seats {
                    s.lvr += lvr(s.l, prev, cur, Some(s.bounds));
                    if active(s) {
                        let i = TIERS.iter().position(|&x| x == s.tier).unwrap();
                        s.fees += share(fee[i], s.l, depth);
                    }
                    let score = (s.fees - s.lvr - s.cost) - (bench_fees - bench_lvr);
                    let want = (next(), next(), next(), next());
                    assert_eq!((s.fees, s.lvr, s.cost, score), want, "{at}");
                }
            }
        }
        assert_eq!(ints.next(), None);
    }

    /// From $1 to $100,000; far below $1 a 10 bp range's liquidity outgrows u64.
    #[test]
    fn extreme_ranges_do_not_overflow() {
        for p in [100_000_000u64, 57_0000_0000, 100_000_0000_0000] {
            for (a, b) in [(-5000, 5000), (-5, 5), (-5000, -4990), (4990, 5000)] {
                let (lo, hi) = range(p, a, b);
                let l = liq(p, lo, hi);
                assert!(lvr(l, p / 2, p * 2, Some((lo, hi))) >= 0);
                assert!(rebalance_cost(l, lo, hi, l, lo, hi, p) == 0);
            }
            lvr(bench_liq(p), p / 2, p * 2, None);
        }
    }
}
