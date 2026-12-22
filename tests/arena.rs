use anchor_lang::prelude::Pubkey;
use solana_keypair::Keypair;
use solana_signer::Signer;
use ysen::{math, state::*};
use ysen_tests::*;

/// Recomputes a round from its public inputs, the way a client verifies it.
fn recompute(arena: &Arena) {
    let p0 = arena.path[0];
    let bench = math::bench_liq(p0);
    let mut tier_ref = [p0; 3];
    let (mut bench_fees, mut bench_lvr) = (0, 0);
    let mut fees = [0i64; MAX_SEATS];
    let mut lvr = [0i64; MAX_SEATS];
    let position = |s: &Seat, t: usize| {
        if s.rebalance_tick > 0 && t >= s.rebalance_tick as usize {
            let (lo, hi) = (s.lo, s.hi);
            (
                math::liq(arena.path[s.rebalance_tick as usize - 1], lo, hi),
                lo,
                hi,
            )
        } else {
            let (lo, hi) = math::range(p0, s.lo_bps, s.hi_bps);
            (math::liq(p0, lo, hi), lo, hi)
        }
    };
    for t in 1..arena.tick_count as usize {
        let (prev, cur) = (arena.path[t - 1], arena.path[t]);
        let flow = math::flow(&arena.seed, t as u32, cur, &mut tier_ref);
        let open: Vec<_> = (0..MAX_SEATS)
            .filter(|i| arena.seats[*i].kind != SEAT_EMPTY)
            .map(|i| (i, position(&arena.seats[i], t)))
            .collect();
        let inside = |lo: u64, hi: u64| (lo..=hi).contains(&cur);
        let mut depth = (1 + math::EXT_DEPTH as u128) * bench as u128;
        for (_, (l, lo, hi)) in &open {
            depth += if inside(*lo, *hi) { *l as u128 } else { 0 };
        }
        bench_fees += math::share(flow.fee[1], bench, depth);
        bench_lvr += math::lvr(bench, prev, cur, None);
        for (i, (l, lo, hi)) in open {
            lvr[i] += math::lvr(l, prev, cur, Some((lo, hi)));
            if inside(lo, hi) {
                let tier = math::TIERS
                    .iter()
                    .position(|t| *t == arena.seats[i].tier_bps)
                    .unwrap();
                fees[i] += math::share(flow.fee[tier], l, depth);
            }
        }
    }
    assert_eq!((arena.bench_fees, arena.bench_lvr), (bench_fees, bench_lvr));
    for (i, s) in arena
        .seats
        .iter()
        .enumerate()
        .filter(|(_, s)| s.kind != SEAT_EMPTY)
    {
        assert_eq!((s.fees, s.lvr), (fees[i], lvr[i]), "seat {i}");
        assert_eq!(
            s.score,
            fees[i] - lvr[i] - s.cost - (bench_fees - bench_lvr)
        );
    }
}

/// A path that wobbles about 5 bps per tick around the entry price.
fn price(t: u64) -> u64 {
    let wobble = [0i64, 6, -3, 9, 2, -7, 4, -1];
    (P0 as i64 + P0 as i64 / 10_000 * wobble[t as usize % wobble.len()]) as u64
}

/// Runs the crank until every tick is scored; returns the highest cost of a run.
fn play(w: &mut World) -> u64 {
    let mut most = 0;
    while w.arena(Er).tick_count < TICKS {
        let t = w.arena(Er).tick_count;
        w.set_price(price(t as u64), 0);
        most = most.max(w.crank_run().unwrap());
        assert_eq!(w.arena(Er).tick_count, t + 1);
    }
    most
}

fn free_arena() -> World {
    let mut w = World::new(0);
    let admin = w.admin.insecure_clone();
    w.delegate(&admin).unwrap();
    w
}

fn paid_arena() -> (World, Keypair, Keypair, Keypair) {
    let mut w = World::new(ENTRY);
    let (a, b) = (w.funded_player(), w.funded_player());
    let session = Keypair::new();
    w.join(&a, -4000, 4000, key(&session)).unwrap();
    // Far above the market: earns nothing and holds no liquidity in range.
    w.join(&b, 100, 200, Pubkey::default()).unwrap();
    (w, a, b, session)
}

fn balance(w: &World, target: magicsvm::TransactionTarget, who: Pubkey) -> u64 {
    w.svm
        .get_account_for(target, &addr(who))
        .map_or(0, |a| a.lamports)
}

#[test]
fn guests_without_sol_play_a_free_round() {
    let mut w = free_arena();
    let (guest, rival, stranger) = (Keypair::new(), Keypair::new(), Keypair::new());
    w.join_free(&guest, -20, 20, 30).unwrap();
    w.join_free(&rival, -300, 300, 100).unwrap();
    rejects(w.start(&stranger, 0), "LobbyTooYoung");
    rejects(w.next_round(&guest), "WrongPhase");
    let reserve = balance(&w, Er, w.arena);
    w.start(&guest, 0).unwrap();
    assert!(
        balance(&w, Er, w.arena) < reserve,
        "the arena pays the crank's rent"
    );
    let arena = w.arena(Er);
    assert_eq!((arena.status, arena.seat_count), (STARTING, 5));
    assert!(arena.seats[2..5].iter().all(|s| s.kind == SEAT_HOUSE));
    rejects(w.join_free(&stranger, -20, 20, 30), "WrongPhase");

    // Runs before the seed lands succeed without counting.
    w.crank_run().unwrap();
    assert_eq!(w.arena(Er).tick_count, 0);
    w.deliver_vrf();
    assert_eq!(w.arena(Er).status, LIVE);
    rejects(w.rebalance(&guest, -30, 30), "WrongPhase");
    rejects(
        w.send(Er, &[&stranger], &[w.tick_ix()]),
        "IncorrectAuthority",
    );

    // Unusable prices are skipped: stale, then out of bounds.
    w.set_price(P0, 6);
    w.crank_run().unwrap();
    w.set_price(1, 0);
    w.crank_run().unwrap();
    assert_eq!(w.arena(Er).tick_count, 0);

    for t in 0..10 {
        w.set_price(price(t), 0);
        w.crank_run().unwrap();
    }
    w.set_price(P0 * 11, 0);
    w.crank_run().unwrap();
    assert_eq!(w.arena(Er).tick_count, 10);
    rejects(w.settle(&guest), "NotOver");

    rejects(w.rebalance(&stranger, -30, 30), "NotSeated");
    rejects(w.rebalance(&guest, 30, -30), "BadRange");
    w.rebalance(&guest, -40, 40).unwrap();
    rejects(w.rebalance(&guest, -30, 30), "AlreadyRebalanced");
    let seat = w.arena(Er).seats[0];
    assert_eq!(seat.rebalance_tick, 10);
    assert!(seat.cost > 0 && seat.prev_liquidity > seat.liquidity);

    play(&mut w);
    w.crank_run().unwrap();
    let last = w.arena(Er);
    assert_eq!(last.tick_count, TICKS, "spare runs do not score");
    rejects(w.rebalance(&rival, -30, 30), "WrongPhase");
    recompute(&last);

    w.settle(&stranger).unwrap();
    let arena = w.arena(Er);
    let result = arena.history[1];
    assert_eq!(
        (arena.status, result.status, result.round),
        (FINISHED, FINISHED, 1)
    );
    let best = last.seats[..5].iter().map(|s| s.score).max().unwrap();
    assert_eq!(result.score, best);
    assert_eq!(last.seats[result.winner_seat as usize].score, best);
    assert_eq!(balance(&w, Er, w.arena), reserve, "crank rent came back");
    rejects(w.settle(&stranger), "NotOver");

    // Everything per-round is cleared, and the arena plays on without Solana.
    w.next_round(&guest).unwrap();
    let arena = w.arena(Er);
    assert_eq!((arena.round, arena.status, arena.tick_count), (2, LOBBY, 0));
    assert!(arena.path.iter().all(|p| *p == 0));
    assert!(arena
        .seats
        .iter()
        .all(|s| s.kind == SEAT_EMPTY && s.score == 0));
    assert_eq!(arena.history[1].round, 1);
    w.join_free(&rival, -50, 50, 5).unwrap();
    w.skip(0, 61);
    w.start(&stranger, 0).unwrap();
    w.deliver_vrf();
    play(&mut w);
    recompute(&w.arena(Er));
    w.settle(&rival).unwrap();
    for who in [&guest, &rival, &stranger] {
        assert_eq!(balance(&w, Base, key(who)) + balance(&w, Er, key(who)), 0);
    }
}

/// Who wins depends on the seed, so set the score of the seat that has to.
fn force_winner(w: &mut World, winner: usize) {
    let mut account = w.svm.get_shared_account_for(Er, &addr(w.arena)).unwrap();
    use magicblock_account::WritableAccount;
    let arena: &mut Arena = bytemuck::from_bytes_mut(&mut account.data_as_mut_slice()[8..]);
    arena.seats[winner].score = i64::MAX;
    w.svm
        .ephemeral_mut()
        .set_account(addr(w.arena), account.into())
        .unwrap();
}

#[test]
fn a_free_win_mints_one_crown_through_the_magic_action() {
    let mut w = free_arena();
    let guest = Keypair::new();
    w.join_free(&guest, -20, 20, 30).unwrap();
    w.start(&guest, 0).unwrap();
    w.deliver_vrf();
    play(&mut w);
    force_winner(&mut w, 0);
    // Lamports parked on the Crown's address must not block it.
    let crown = addr(w.crown(1));
    w.svm.airdrop(&crown, 1_000_000).unwrap();
    w.settle(&guest).unwrap();
    assert!(w.is_delegated());
    assert_eq!(w.arena(Base).history[1].winner, key(&guest));
    assert_eq!(w.crown_owner(1), Some(key(&guest)));
    let asset = w.svm.get_account(&crown).unwrap();
    let text = String::from_utf8_lossy(&asset.data).into_owned();
    assert!(
        text.contains("Ysen Crown #1") && text.contains("Live"),
        "{text}"
    );

    // A repeat changes nothing; a dropped action can be sent by anyone, while delegated.
    w.award(w.arena, 1, key(&guest)).unwrap();
    assert_eq!(w.svm.get_account(&crown).unwrap(), asset);
    w.svm.set_account(crown, Default::default()).unwrap();
    rejects(w.award(w.arena, 1, key(&w.admin)), "WrongPlayer");
    rejects(w.award(w.arena, 2, key(&guest)), "NoSuchRound");
    rejects(w.award(w.arena, 9, key(&guest)), "NoSuchRound");
    w.award(w.arena, 1, key(&guest)).unwrap();
    assert_eq!(w.crown_owner(1), Some(key(&guest)));

    // The same bytes at another address are not an arena.
    let fake = Pubkey::new_unique();
    let copy = w.svm.get_account(&addr(w.arena)).unwrap();
    w.svm.set_account(addr(fake), copy).unwrap();
    rejects(w.award(fake, 1, key(&guest)), "BadArenaAccount");
}

#[test]
fn an_arena_out_of_funds_plays_on_without_commits() {
    let mut w = World::new(0);
    let mut account = w.svm.get_account(&addr(w.arena)).unwrap();
    account.lamports -= ysen::ARENA_RESERVE - 50_000;
    w.svm.set_account(addr(w.arena), account).unwrap();
    let admin = w.admin.insecure_clone();
    w.delegate(&admin).unwrap();
    let guest = Keypair::new();
    for round in 1..=2 {
        w.join_free(&guest, -20, 20, 30).unwrap();
        w.start(&guest, 0).unwrap();
        w.deliver_vrf();
        play(&mut w);
        force_winner(&mut w, 0);
        w.settle(&guest).unwrap();
        assert_eq!(w.arena(Er).history[round].winner, key(&guest));
        assert_eq!(w.arena(Base).history[round].round, 0);
        w.next_round(&guest).unwrap();
    }
}

#[test]
fn bad_joins_and_settings_are_rejected() {
    let mut w = free_arena();
    let guest = Keypair::new();
    for (lo, hi) in [
        (20, -20),
        (0, 0),
        (0, 9),
        (-5001, 0),
        (0, 5001),
        (i16::MIN, i16::MAX),
    ] {
        rejects(w.join_free(&guest, lo, hi, 30), "BadRange");
    }
    rejects(w.join_free(&guest, -20, 20, 31), "BadTier");
    rejects(w.start(&guest, 0), "TooFewPlayers");
    w.join_free(&guest, 0, 10, 30).unwrap();
    rejects(w.join_free(&guest, -20, 20, 30), "Duplicate");
    for _ in 1..MAX_SEATS {
        w.join_free(&Keypair::new(), -20, 20, 5).unwrap();
    }
    rejects(w.join_free(&Keypair::new(), -20, 20, 30), "Full");
    rejects(w.start(&guest, 1), "AccountOwnedByWrongProgram");

    for (ticks, interval) in [(29, 40), (451, 40), (30, 9), (30, 501), (30, u64::MAX)] {
        let create = w.create_arena_ix(2, 0, ticks, interval);
        rejects(w.base(&[], create), "BadArena");
    }
}

#[test]
fn six_seat_tick_fits_the_budget() {
    let mut w = free_arena();
    let guests: Vec<_> = (0..MAX_SEATS).map(|_| Keypair::new()).collect();
    for (i, guest) in guests.iter().enumerate() {
        w.join_free(guest, -20 - i as i16, 20, 30).unwrap();
    }
    w.start(&guests[0], 0).unwrap();
    assert!(w.arena(Er).seats.iter().all(|s| s.kind == SEAT_PLAYER));
    w.deliver_vrf();
    let most = play(&mut w);
    println!("most expensive crank run with 6 seats: {most} CU");
    assert!(most <= 200_000);
    recompute(&w.arena(Er));
}

#[test]
fn a_late_seed_is_ignored() {
    let mut w = free_arena();
    let guest = Keypair::new();
    w.join_free(&guest, -20, 20, 30).unwrap();
    w.start(&guest, 0).unwrap();
    rejects(w.settle(&guest), "NotOver");
    w.skip(20_000, 200);
    w.settle(&guest).unwrap();
    assert_eq!(w.arena(Er).history[1].status, VOID);
    w.next_round(&guest).unwrap();
    w.join_free(&guest, -20, 20, 30).unwrap();
    w.deliver_vrf();
    assert_eq!((w.arena(Er).status, w.arena(Er).seed), (LOBBY, [0; 32]));

    // Also while the next round waits for its own seed.
    w.start(&guest, 0).unwrap();
    w.skip(20_000, 200);
    w.settle(&guest).unwrap();
    w.next_round(&guest).unwrap();
    w.join_free(&guest, -20, 20, 30).unwrap();
    w.start(&guest, 0).unwrap();
    let slot = w.clock().slot;
    let results = w.svm.warp_to_slot(slot + 1);
    assert_eq!(results.len(), 2);
    assert_eq!(w.arena(Er).status, LIVE);
}

#[test]
fn the_pot_reaches_the_winner_once() {
    let (mut w, a, b, session) = paid_arena();
    let pot = 2 * ENTRY;
    assert_eq!(w.tokens(w.arena), pot);
    rejects(w.delegate(&session), "insufficient lamports");
    w.delegate(&w.admin.insecure_clone()).unwrap();
    rejects(w.join_free(&Keypair::new(), -20, 20, 30), "FreeOnly");
    let admin = w.admin.insecure_clone();
    w.create_scenario(&admin, 1).unwrap();
    w.write_scenario(1, 0, vec![P0; TICKS as usize]).unwrap();
    rejects(w.start(&session, 1), "FreeOnly");
    w.start(&session, 0).unwrap();
    assert_eq!(w.arena(Er).seat_count, 2, "no house seats");
    w.deliver_vrf();
    w.set_price(P0, 0);
    w.crank_run().unwrap();
    w.rebalance(&session, -3000, 3000).unwrap();
    rejects(w.rebalance(&a, -3000, 3000), "AlreadyRebalanced");
    play(&mut w);
    let arena = w.arena(Er);
    recompute(&arena);
    let (winner, loser, seat) = if arena.seats[0].score >= arena.seats[1].score {
        (&a, &b, 0)
    } else {
        (&b, &a, 1)
    };
    let vault = addr(w.ata(w.arena));
    let full_vault = w.svm.get_account(&vault).unwrap();
    let before = (w.tokens(key(winner)), w.tokens(key(loser)));

    w.settle(&Keypair::new()).unwrap();
    assert!(!w.is_delegated());
    assert_eq!(w.arena(Base).history[1].winner_seat, seat);
    assert_eq!(w.tokens(key(winner)), before.0 + pot);
    assert_eq!((w.tokens(key(loser)), w.tokens(w.arena)), (before.1, 0));
    assert_eq!(w.crown_owner(1), Some(key(winner)));

    w.award(w.arena, 1, key(winner)).unwrap();
    assert_eq!(w.tokens(key(winner)), before.0 + pot);
    rejects(w.refund(0, key(&a)), "WrongPhase");
    rejects(w.leave(&a), "WrongPhase");
    rejects(w.delegate(&admin), "WrongPhase");

    // The action was dropped: anyone can pay the winner, and only the winner.
    w.svm.set_account(vault, full_vault).unwrap();
    w.svm
        .set_account(addr(w.crown(1)), Default::default())
        .unwrap();
    rejects(w.award(w.arena, 1, key(loser)), "WrongPlayer");
    let admin_sol = balance(&w, Base, key(&admin));
    let cost = w.award(w.arena, 1, key(winner)).unwrap();
    let spent = admin_sol - balance(&w, Base, key(&admin));
    println!("award with pot and Crown: {cost} CU, {spent} lamports");
    assert!(cost < 200_000 && spent < ysen::ESCROW_RESERVE / 4);
    assert_eq!(w.crown_owner(1), Some(key(winner)));
    assert_eq!(
        (w.tokens(key(winner)), w.tokens(w.arena)),
        (before.0 + 2 * pot, 0)
    );
}

#[test]
fn void_rounds_and_abandoned_lobbies_refund_everyone() {
    for started in [true, false] {
        let (mut w, a, b, _) = paid_arena();
        w.delegate(&w.admin.insecure_clone()).unwrap();
        if started {
            w.start(&a, 0).unwrap();
            w.deliver_vrf();
            w.crank_run().unwrap();
            w.skip(20_000, 0);
        } else {
            w.skip(0, 100);
            rejects(w.settle(&a), "NotOver");
            w.skip(0, 21);
        }
        w.settle(&b).unwrap();
        assert!(!w.is_delegated());
        assert_eq!(w.arena(Base).status, VOID);
        assert_eq!(w.crown_owner(1), None);
        rejects(w.award(w.arena, 1, key(&a)), "NoSuchRound");
        rejects(w.refund(0, key(&b)), "WrongPlayer");
        w.refund(0, key(&a)).unwrap();
        rejects(w.refund(0, key(&a)), "NotSeated");
        rejects(w.refund(200, key(&a)), "NotSeated");
        w.refund(1, key(&b)).unwrap();
        assert_eq!(w.tokens(key(&a)), ysen::FAUCET_AMOUNT);
        assert_eq!(w.tokens(key(&b)), ysen::FAUCET_AMOUNT);
        assert_eq!(w.tokens(w.arena), 0);
    }
}

#[test]
fn paid_lobby_rules() {
    let (mut w, a, _b, session) = paid_arena();
    let c = w.funded_player();
    rejects(w.join(&a, -20, 20, Pubkey::default()), "Duplicate");
    rejects(w.join(&c, -20, 20, key(&session)), "Duplicate");
    // Naming another player's key as a session does not capture their seat.
    w.leave(&a).unwrap();
    assert_eq!(w.tokens(key(&a)), ysen::FAUCET_AMOUNT);
    rejects(w.leave(&a), "NotSeated");
    let admin = w.admin.insecure_clone();
    rejects(w.delegate(&admin), "TooFewPlayers");
    w.join(&c, -20, 20, key(&a)).unwrap();
    w.join(&a, -30, 30, Pubkey::default()).unwrap();
    w.svm.airdrop(&session.pubkey(), SOL).unwrap();
    rejects(w.delegate(&session), "NotSeated");
    w.svm.airdrop(&a.pubkey(), SOL).unwrap();
    w.delegate(&a).unwrap();
    w.start(&a, 0).unwrap();
    w.deliver_vrf();
    w.crank_run().unwrap();
    w.rebalance(&a, -40, 40).unwrap();
    let arena = w.arena(Er);
    assert_eq!(
        (arena.seats[0].owner, arena.seats[0].rebalance_tick),
        (key(&c), 0)
    );
    assert_eq!(
        (arena.seats[2].owner, arena.seats[2].rebalance_tick),
        (key(&a), 1)
    );
}

#[test]
fn replays_run_on_recorded_prices() {
    let mut w = free_arena();
    let stranger = Keypair::new();
    w.svm.airdrop(&stranger.pubkey(), SOL).unwrap();
    rejects(w.create_scenario(&stranger, 1), "ConstraintRaw");
    let admin = w.admin.insecure_clone();
    rejects(w.create_scenario(&admin, 0), "BadScenario");
    w.create_scenario(&admin, 1).unwrap();
    let path: Vec<u64> = (0..TICKS as u64).map(price).collect();
    rejects(w.write_scenario(1, 1, path.clone()), "BadScenario");
    rejects(w.write_scenario(1, 0, vec![0]), "BadScenario");
    w.write_scenario(1, 0, path[..20].to_vec()).unwrap();
    let guest = Keypair::new();
    w.join_free(&guest, -20, 20, 30).unwrap();
    rejects(w.start(&guest, 1), "BadScenario");
    w.write_scenario(1, 20, path[20..].to_vec()).unwrap();
    w.start(&guest, 1).unwrap();
    w.deliver_vrf();
    for _ in 0..TICKS {
        w.crank_run().unwrap();
    }
    let arena = w.arena(Er);
    assert_eq!(arena.path[..TICKS as usize], path);
    recompute(&arena);
    w.settle(&guest).unwrap();
}
