//! Drives the compiled program on MagicSVM's two ledgers. Run `pnpm build` first.
use anchor_lang::{
    prelude::{Instructions, Pubkey},
    solana_program::sysvar::SysvarId,
    system_program, Discriminator, Id, InstructionData, ToAccountMetas,
};
use anchor_spl::associated_token::{
    get_associated_token_address,
    spl_associated_token_account::instruction::create_associated_token_account_idempotent,
};
use ephemeral_rollups_sdk::{
    anchor::{DelegationProgram, MagicProgram},
    consts::{EPHEMERAL_VAULT_ID, MAGIC_CONTEXT_ID, MAGIC_PROGRAM_ID},
    crank::hydra::find_ephemeral_crank_pda,
    pda::{
        delegate_buffer_pda_from_delegated_account_and_owner_program,
        delegation_metadata_pda_from_delegated_account,
        delegation_record_pda_from_delegated_account, ephemeral_balance_pda_from_payer,
        magic_fee_vault_pda_from_validator,
    },
};
use magicsvm::{MagicSVM, TransactionTarget};
use solana_account::Account;
use solana_address::Address;
use solana_clock::Clock;
use solana_instruction::{AccountMeta, Instruction};
use solana_keypair::Keypair;
use solana_message::Message;
use solana_signer::Signer;
use solana_transaction::Transaction;
use ysen::{accounts, instruction, metaplex, state::*};

pub use TransactionTarget::{Base, Ephemeral as Er};

pub const SOL: u64 = 1_000_000_000;
pub const ENTRY: u64 = 5_000_000;
pub const TICKS: u16 = 30;
pub const INTERVAL: u64 = 40;
/// $140.00
pub const P0: u64 = 14_000_000_000;
const LOADER: Pubkey = Pubkey::from_str_const("BPFLoaderUpgradeab1e11111111111111111111111");
const VRF: Pubkey = Pubkey::from_str_const("Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz");
const QUEUE: Pubkey = Pubkey::from_str_const("5hBR571xnXppuCPveTrctfTU7tJLSN94nq7kv7FRK5Tc");
const SLOT_HASHES: Pubkey = Pubkey::from_str_const("SysvarS1otHashes111111111111111111111111111");

pub fn addr(key: Pubkey) -> Address {
    Address::new_from_array(key.to_bytes())
}

pub fn key(signer: &Keypair) -> Pubkey {
    Pubkey::new_from_array(signer.pubkey().to_bytes())
}

fn pda(seeds: &[&[u8]]) -> Pubkey {
    Pubkey::find_program_address(seeds, &ysen::ID).0
}

fn ix(data: impl InstructionData, accounts: impl ToAccountMetas) -> Instruction {
    Instruction {
        program_id: addr(ysen::ID),
        accounts: accounts
            .to_account_metas(None)
            .into_iter()
            .map(|m| AccountMeta {
                pubkey: addr(m.pubkey),
                is_signer: m.is_signer,
                is_writable: m.is_writable,
            })
            .collect(),
        data: data.data(),
    }
}

pub struct World {
    pub svm: MagicSVM,
    /// Creates arenas and pays on Solana. Rollup transactions are signed by unfunded keys.
    pub admin: Keypair,
    pub cranker: Keypair,
    pub arena: Pubkey,
    pub mint: Pubkey,
}

impl World {
    pub fn new(entry: u64) -> Self {
        let admin = Keypair::new();
        let mut svm = MagicSVM::new();
        let root = env!("CARGO_MANIFEST_DIR");
        let elf = std::fs::read(format!("{root}/../target/deploy/ysen.so")).expect("pnpm build");
        svm.add_program_with_loader(addr(ysen::ID), &elf, addr(LOADER))
            .unwrap();
        let program_data = addr(Self::program_data());
        let mut account = svm.get_account(&program_data).unwrap();
        account.data[12] = 1; // Some(upgrade authority)
        account.data[13..45].copy_from_slice(key(&admin).as_ref());
        svm.set_account(program_data, account).unwrap();
        for (id, file) in [
            (ysen::HYDRA, "hydra_ephemeral"),
            (metaplex::CORE_ID, "mpl_core"),
            (metaplex::TOKEN_METADATA_ID, "token_metadata"),
        ] {
            svm.add_program_from_file(addr(id), format!("{root}/fixtures/{file}.so"))
                .unwrap();
        }
        svm.airdrop(&admin.pubkey(), 100 * SOL).unwrap();
        // MagicSVM's validator has another key, so give it the real one's fee vault.
        let fee_vault = addr(magic_fee_vault_pda_from_validator(&ysen::VALIDATOR));
        svm.airdrop(&fee_vault, SOL).unwrap();
        svm.delegate_account(fee_vault).unwrap();

        let arena = pda(&[b"arena", &1u64.to_le_bytes()]);
        let mut world = Self {
            svm,
            admin,
            cranker: Keypair::new(),
            arena,
            mint: pda(&[b"mint"]),
        };
        world.set_clock(1_000, 1_000_000);
        world.set_price(P0, 0);
        let create = world.create_arena_ix(1, entry, TICKS, INTERVAL);
        world.base(&[], create).unwrap();
        if entry > 0 {
            let metadata = Pubkey::find_program_address(
                &[
                    b"metadata",
                    metaplex::TOKEN_METADATA_ID.as_ref(),
                    world.mint.as_ref(),
                ],
                &metaplex::TOKEN_METADATA_ID,
            )
            .0;
            let init = ix(
                instruction::InitTestMint {},
                accounts::InitTestMint {
                    payer: key(&world.admin),
                    mint: world.mint,
                    metadata,
                    token_metadata_program: metaplex::TOKEN_METADATA_ID,
                    token_program: anchor_spl::token::ID,
                    system_program: system_program::ID,
                },
            );
            world.base(&[], init).unwrap();
            world.create_ata(arena);
        }
        world
    }

    pub fn program_data() -> Pubkey {
        Pubkey::find_program_address(&[ysen::ID.as_ref()], &LOADER).0
    }

    pub fn create_arena_ix(&self, id: u64, entry: u64, ticks: u16, interval: u64) -> Instruction {
        let arena = pda(&[b"arena", &id.to_le_bytes()]);
        ix(
            instruction::CreateArena {
                id,
                entry,
                ticks_total: ticks,
                interval_slots: interval,
            },
            accounts::CreateArena {
                authority: key(&self.admin),
                arena,
                escrow: ephemeral_balance_pda_from_payer(&arena, ysen::ESCROW_INDEX),
                system_program: system_program::ID,
            },
        )
    }

    /// Err holds the error and logs; Ok the compute units used.
    pub fn send(
        &mut self,
        target: TransactionTarget,
        signers: &[&Keypair],
        ixs: &[Instruction],
    ) -> Result<u64, String> {
        self.svm.expire_blockhash_for(target);
        let tx = Transaction::new(
            signers,
            Message::new(ixs, Some(&signers[0].pubkey())),
            self.svm.latest_blockhash_for(target),
        );
        self.svm
            .send_transaction_to(target, tx)
            .map(|meta| meta.compute_units_consumed)
            .map_err(|e| format!("{:?}\n{}", e.err, e.meta.logs.join("\n")))
    }

    /// Sends on Solana; the admin pays.
    pub fn base(&mut self, signers: &[&Keypair], ix: Instruction) -> Result<u64, String> {
        let admin = self.admin.insecure_clone();
        let all: Vec<_> = std::iter::once(&admin)
            .chain(
                signers
                    .iter()
                    .copied()
                    .filter(|s| s.pubkey() != admin.pubkey()),
            )
            .collect();
        self.send(Base, &all, &[ix])
    }

    pub fn set_clock(&mut self, slot: u64, unix_timestamp: i64) {
        self.svm.set_sysvar(&Clock {
            slot,
            unix_timestamp,
            ..Default::default()
        });
    }

    pub fn clock(&self) -> Clock {
        self.svm.ephemeral().get_sysvar::<Clock>()
    }

    /// Moves on without delivering pending randomness.
    pub fn skip(&mut self, slots: u64, seconds: i64) {
        let clock = self.clock();
        self.set_clock(clock.slot + slots, clock.unix_timestamp + seconds);
    }

    pub fn deliver_vrf(&mut self) {
        let results = self.svm.warp_to_slot(self.clock().slot + 1);
        assert_eq!(results.len(), 1);
        if let Err(e) = &results[0] {
            panic!("callback: {:?} {:#?}", e.err, e.meta.logs);
        }
    }

    pub fn set_price(&mut self, price: u64, age: i64) {
        let mut data = vec![0; 144];
        data[73..81].copy_from_slice(&price.to_le_bytes());
        data[89..93].copy_from_slice(&8i32.to_le_bytes());
        data[93..101].copy_from_slice(&(self.clock().unix_timestamp - age).to_le_bytes());
        let account = Account {
            lamports: SOL,
            data,
            owner: addr(ysen::FEED_OWNER),
            ..Default::default()
        };
        self.svm.set_account(addr(ysen::FEED), account).unwrap();
    }

    pub fn arena(&self, target: TransactionTarget) -> Arena {
        let data = self
            .svm
            .get_account_for(target, &addr(self.arena))
            .unwrap()
            .data;
        assert_eq!(&data[..8], Arena::DISCRIMINATOR);
        bytemuck::pod_read_unaligned(&data[8..])
    }

    pub fn join_free(&mut self, who: &Keypair, lo: i16, hi: i16, tier: u16) -> Result<u64, String> {
        let join = ix(
            instruction::JoinFree {
                lo_bps: lo,
                hi_bps: hi,
                tier_bps: tier,
            },
            accounts::JoinFree {
                player: key(who),
                arena: self.arena,
            },
        );
        self.send(Er, &[who], &[join])
    }

    pub fn ata(&self, owner: Pubkey) -> Pubkey {
        get_associated_token_address(&owner, &self.mint)
    }

    fn create_ata(&mut self, owner: Pubkey) {
        let create = create_associated_token_account_idempotent(
            &key(&self.admin),
            &owner,
            &self.mint,
            &anchor_spl::token::ID,
        );
        let create = Instruction {
            program_id: addr(create.program_id),
            accounts: create
                .accounts
                .into_iter()
                .map(|m| AccountMeta {
                    pubkey: addr(m.pubkey),
                    is_signer: m.is_signer,
                    is_writable: m.is_writable,
                })
                .collect(),
            data: create.data,
        };
        self.base(&[], create).unwrap();
    }

    pub fn tokens(&self, owner: Pubkey) -> u64 {
        let account = self.svm.get_account(&addr(self.ata(owner))).unwrap();
        u64::from_le_bytes(account.data[64..72].try_into().unwrap())
    }

    /// A new player with 100 test USDC and no SOL.
    pub fn funded_player(&mut self) -> Keypair {
        let player = Keypair::new();
        self.create_ata(key(&player));
        let faucet = ix(
            instruction::Faucet {},
            accounts::Faucet {
                mint: self.mint,
                user_token: self.ata(key(&player)),
                token_program: anchor_spl::token::ID,
            },
        );
        self.base(&[], faucet).unwrap();
        player
    }

    pub fn join(
        &mut self,
        who: &Keypair,
        lo: i16,
        hi: i16,
        session: Pubkey,
    ) -> Result<u64, String> {
        let join = ix(
            instruction::Join {
                lo_bps: lo,
                hi_bps: hi,
                tier_bps: 30,
                session,
            },
            accounts::Join {
                player: key(who),
                arena: self.arena,
                player_token: self.ata(key(who)),
                vault: self.ata(self.arena),
                token_program: anchor_spl::token::ID,
            },
        );
        self.base(&[who], join)
    }

    pub fn leave(&mut self, who: &Keypair) -> Result<u64, String> {
        let leave = ix(
            instruction::Leave {},
            accounts::Leave {
                player: key(who),
                arena: self.arena,
                player_token: self.ata(key(who)),
                vault: self.ata(self.arena),
                token_program: anchor_spl::token::ID,
            },
        );
        self.base(&[who], leave)
    }

    pub fn refund(&mut self, seat: u8, to: Pubkey) -> Result<u64, String> {
        let refund = ix(
            instruction::Refund { seat },
            accounts::Refund {
                arena: self.arena,
                player_token: self.ata(to),
                vault: self.ata(self.arena),
                token_program: anchor_spl::token::ID,
            },
        );
        self.base(&[], refund)
    }

    pub fn delegate(&mut self, payer: &Keypair) -> Result<u64, String> {
        let arena = self.arena;
        let delegate = ix(
            instruction::DelegateArena {},
            accounts::DelegateArena {
                payer: key(payer),
                buffer_arena: delegate_buffer_pda_from_delegated_account_and_owner_program(
                    &arena,
                    &ysen::ID,
                ),
                delegation_record_arena: delegation_record_pda_from_delegated_account(&arena),
                delegation_metadata_arena: delegation_metadata_pda_from_delegated_account(&arena),
                arena,
                owner_program: ysen::ID,
                delegation_program: DelegationProgram::id(),
                system_program: system_program::ID,
            },
        );
        self.base(&[payer], delegate)
    }

    pub fn is_delegated(&self) -> bool {
        self.svm.get_account(&addr(self.arena)).unwrap().owner == addr(DelegationProgram::id())
    }

    pub fn crank(&self, round: u64) -> Pubkey {
        let mut seed = [0; 32];
        seed[..8].copy_from_slice(&round.to_le_bytes());
        let (crank, _) = find_ephemeral_crank_pda(&self.arena.to_bytes(), &seed);
        Pubkey::new_from_array(crank.to_bytes())
    }

    pub fn scenario(id: u8) -> Pubkey {
        pda(&[b"scenario", &[id]])
    }

    pub fn start(&mut self, who: &Keypair, scenario: u8) -> Result<u64, String> {
        let round = self.arena(Er).round;
        let start = ix(
            instruction::Start { scenario },
            accounts::Start {
                payer: key(who),
                arena: self.arena,
                scenario: (scenario > 0).then(|| Self::scenario(scenario)),
                crank: self.crank(round),
                vault: EPHEMERAL_VAULT_ID,
                magic_program: MAGIC_PROGRAM_ID,
                hydra_program: ysen::HYDRA,
                oracle_queue: QUEUE,
                program_identity: pda(&[b"identity"]),
                vrf_program: VRF,
                slot_hashes: SLOT_HASHES,
                system_program: system_program::ID,
            },
        );
        self.send(Er, &[who], &[start])
    }

    pub fn tick_ix(&self) -> Instruction {
        ix(
            instruction::Tick {},
            accounts::Tick {
                arena: self.arena,
                price_source: self.arena(Er).price_source,
                instructions_sysvar: Instructions::id(),
            },
        )
    }

    /// One Hydra run at the next due slot.
    pub fn crank_run(&mut self) -> Result<u64, String> {
        let crank = addr(self.crank(self.arena(Er).round));
        let cranker = self.cranker.insecure_clone();
        let trigger = Instruction::new_with_bytes(
            addr(ysen::HYDRA),
            &[hydra_api::ix::TRIGGER],
            vec![
                AccountMeta::new(crank, false),
                AccountMeta::new(cranker.pubkey(), true),
                AccountMeta::new_readonly(addr(Instructions::id()), false),
            ],
        );
        self.skip(INTERVAL, 0);
        self.send(Er, &[&cranker], &[trigger, self.tick_ix()])
    }

    pub fn rebalance(&mut self, signer: &Keypair, lo: i16, hi: i16) -> Result<u64, String> {
        let rebalance = ix(
            instruction::Rebalance {
                lo_bps: lo,
                hi_bps: hi,
            },
            accounts::Rebalance {
                signer: key(signer),
                arena: self.arena,
            },
        );
        self.send(Er, &[signer], &[rebalance])
    }

    pub fn settle(&mut self, who: &Keypair) -> Result<u64, String> {
        let arena = self.arena(Er);
        let settle = ix(
            instruction::Settle {},
            accounts::Settle {
                arena: self.arena,
                crank: (arena.crank != Pubkey::default()).then_some(arena.crank),
                vault: EPHEMERAL_VAULT_ID,
                hydra_program: ysen::HYDRA,
                fee_vault: magic_fee_vault_pda_from_validator(&ysen::VALIDATOR),
                magic_program: MagicProgram::id(),
                magic_context: MAGIC_CONTEXT_ID,
            },
        );
        let cost = self.send(Er, &[who], &[settle])?;
        if arena.entry > 0 {
            // Real undelegation closes these. MagicSVM keeps them and delegates the arena
            // again when anything passes it as writable, which the action does.
            for key in [
                delegation_record_pda_from_delegated_account(&self.arena),
                delegation_metadata_pda_from_delegated_account(&self.arena),
            ] {
                self.svm.set_account(addr(key), Account::default()).unwrap();
            }
            self.svm.undelegate_account(addr(self.arena));
        }
        Ok(cost)
    }

    pub fn next_round(&mut self, who: &Keypair) -> Result<u64, String> {
        let next = ix(
            instruction::NextRound {},
            accounts::NextRound { arena: self.arena },
        );
        self.send(Er, &[who], &[next])
    }

    pub fn crown(&self, round: u64) -> Pubkey {
        pda(&[b"crown", self.arena.as_ref(), &round.to_le_bytes()])
    }

    pub fn crown_owner(&self, round: u64) -> Option<Pubkey> {
        let account = self.svm.get_account(&addr(self.crown(round)))?;
        // Core asset: key byte, then the owner.
        (account.owner == addr(metaplex::CORE_ID))
            .then(|| Pubkey::new_from_array(account.data[1..33].try_into().unwrap()))
    }

    /// Award sent by hand, as a retry does.
    pub fn award(&mut self, arena: Pubkey, round: u64, winner: Pubkey) -> Result<u64, String> {
        let paid = self.svm.get_account(&addr(self.mint)).is_some();
        let award = ix(
            instruction::Award { round },
            accounts::Award {
                arena,
                winner,
                crown: pda(&[b"crown", arena.as_ref(), &round.to_le_bytes()]),
                core_program: metaplex::CORE_ID,
                system_program: system_program::ID,
                vault: paid.then(|| self.ata(self.arena)),
                winner_token: paid.then(|| self.ata(winner)),
                token_program: paid.then_some(anchor_spl::token::ID),
                source_program: ysen::ID,
                escrow_auth: ysen::ID,
                payer: key(&self.admin),
            },
        );
        self.base(&[], award)
    }

    pub fn create_scenario(&mut self, authority: &Keypair, id: u8) -> Result<u64, String> {
        let create = ix(
            instruction::CreateScenario {
                id,
                name: [b'x'; 32],
                recorded_at: 1,
            },
            accounts::CreateScenario {
                authority: key(authority),
                scenario: Self::scenario(id),
                program: ysen::ID,
                program_data: Self::program_data(),
                system_program: system_program::ID,
            },
        );
        self.base(&[authority], create)
    }

    pub fn write_scenario(&mut self, id: u8, offset: u16, prices: Vec<u64>) -> Result<u64, String> {
        let write = ix(
            instruction::WriteScenario { offset, prices },
            accounts::WriteScenario {
                authority: key(&self.admin),
                scenario: Self::scenario(id),
            },
        );
        self.base(&[], write)
    }
}

/// Fails unless `result` is this program's (or the runtime's) named error.
#[track_caller]
pub fn rejects(result: Result<u64, String>, name: &str) {
    match result {
        Ok(_) => panic!("expected {name}, but it succeeded"),
        Err(e) => assert!(e.contains(name), "expected {name}, got {e}"),
    }
}
