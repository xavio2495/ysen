//! Hand-encoded Metaplex CPIs: one call each, so not worth two dependencies.
use crate::state::RoundResult;
use anchor_lang::prelude::*;
use anchor_lang::solana_program::{instruction::Instruction, program::invoke_signed};

pub const CORE_ID: Pubkey = pubkey!("CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d");
pub const TOKEN_METADATA_ID: Pubkey = pubkey!("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");
/// shortcut: no hosted artwork yet, wallets show only name and attributes; set before a public launch.
const CROWN_URI: &str = "";

fn put(data: &mut Vec<u8>, s: &str) {
    data.extend_from_slice(&(s.len() as u32).to_le_bytes());
    data.extend_from_slice(s.as_bytes());
}

fn usd(p: u64) -> String {
    format!("{}.{:04}", p / 100_000_000, p % 100_000_000 / 10_000)
}

fn bps(score: i64) -> String {
    let hundredths = score.unsigned_abs() / 1_000_000_000;
    let sign = if score < 0 { "-" } else { "" };
    format!("{sign}{}.{:02}", hundredths / 100, hundredths % 100)
}

/// Core `CreateV1` with the result as on-chain attributes. The arena is update
/// authority and no instruction edits a Crown, so it is immutable.
pub fn mint_crown<'info>(
    core: &AccountInfo<'info>,
    crown: &AccountInfo<'info>,
    payer: &AccountInfo<'info>,
    owner: &AccountInfo<'info>,
    arena: &AccountInfo<'info>,
    system_program: &AccountInfo<'info>,
    result: &RoundResult,
    seeds: &[&[u8]],
) -> Result<()> {
    let mut data = vec![0, 0]; // CreateV1, DataState::AccountState
    put(&mut data, &format!("Ysen Crown #{}", result.round));
    put(&mut data, CROWN_URI);
    // Some([(Plugin::Attributes, authority: None)])
    data.extend_from_slice(&[1, 1, 0, 0, 0, 6]);
    let attributes = [
        ("Score (bps)", bps(result.score)),
        ("Range low (USD)", usd(result.lo)),
        ("Range high (USD)", usd(result.hi)),
        ("Fee tier (bps)", result.tier_bps.to_string()),
        ("Ticks", result.ticks.to_string()),
        (
            "Prices",
            if result.scenario == 0 {
                "Live"
            } else {
                "Replay"
            }
            .to_string(),
        ),
    ];
    data.extend_from_slice(&(attributes.len() as u32).to_le_bytes());
    for (key, value) in &attributes {
        put(&mut data, key);
        put(&mut data, value);
    }
    data.push(0);

    // Core reads its own program id as "account not given".
    let none = AccountMeta::new_readonly(CORE_ID, false);
    let ix = Instruction {
        program_id: CORE_ID,
        accounts: vec![
            AccountMeta::new(crown.key(), true),
            none.clone(), // collection
            none.clone(), // authority
            AccountMeta::new(payer.key(), true),
            AccountMeta::new_readonly(owner.key(), false),
            AccountMeta::new_readonly(arena.key(), false), // update authority
            AccountMeta::new_readonly(system_program.key(), false),
            none, // log wrapper
        ],
        data,
    };
    invoke_signed(
        &ix,
        &[
            core.clone(),
            crown.clone(),
            payer.clone(),
            owner.clone(),
            arena.clone(),
            system_program.clone(),
        ],
        &[seeds],
    )?;
    Ok(())
}

/// Token Metadata `CreateMetadataAccountV3`, so wallets label the mint as a test token.
pub fn name_test_mint<'info>(
    program: &AccountInfo<'info>,
    metadata: &AccountInfo<'info>,
    mint: &AccountInfo<'info>,
    payer: &AccountInfo<'info>,
    system_program: &AccountInfo<'info>,
    seeds: &[&[u8]],
) -> Result<()> {
    let mut data = vec![33];
    put(&mut data, "Ysen Test USDC (no value)");
    put(&mut data, "tUSDC");
    put(&mut data, "");
    // No royalty, creators, collection or uses; immutable; no collection details.
    data.extend_from_slice(&[0; 7]);
    let ix = Instruction {
        program_id: TOKEN_METADATA_ID,
        accounts: vec![
            AccountMeta::new(metadata.key(), false),
            AccountMeta::new_readonly(mint.key(), false),
            AccountMeta::new_readonly(mint.key(), true), // mint authority
            AccountMeta::new(payer.key(), true),
            AccountMeta::new_readonly(mint.key(), false), // update authority
            AccountMeta::new_readonly(system_program.key(), false),
        ],
        data,
    };
    invoke_signed(
        &ix,
        &[
            program.clone(),
            metadata.clone(),
            mint.clone(),
            payer.clone(),
            system_program.clone(),
        ],
        &[seeds],
    )?;
    Ok(())
}

/// Anyone can send lamports to a future Crown address, and Core cannot create an
/// account that already holds some. Sweep them to the payer first.
pub fn sweep<'info>(
    from: &AccountInfo<'info>,
    to: &AccountInfo<'info>,
    system_program: &AccountInfo<'info>,
    seeds: &[&[u8]],
) -> Result<()> {
    anchor_lang::system_program::transfer(
        CpiContext::new_with_signer(
            system_program.key(),
            anchor_lang::system_program::Transfer {
                from: from.clone(),
                to: to.clone(),
            },
            &[seeds],
        ),
        from.lamports(),
    )
}
