// Ysen instructions a player's browser sends, all on the rollup.
import type { Strategy } from '@ysen/scorer'
import { PublicKey, SystemProgram, TransactionInstruction } from '@solana/web3.js'

const key = (s: string) => new PublicKey(s)
export const PROGRAM = key('3Ay6AfQPC6pQzRuPKrsafHvAzSxQr7XttZ1XcVH4StNg')
const VALIDATOR = key('MAS1Dt9qreoRMQ14YQuhg8UTZMMzDdKhmkZMECCzk57')
const DELEGATION = key('DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh')
const HYDRA = key('eHyd5BU8QffvHi4GnXwxrK4WpS7pM2x9UGKHBWii7mf')
const VRF = key('Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz')
const VRF_QUEUE = key('5hBR571xnXppuCPveTrctfTU7tJLSN94nq7kv7FRK5Tc')
const MAGIC = key('Magic11111111111111111111111111111111111111')
const MAGIC_CONTEXT = key('MagicContext1111111111111111111111111111111')
const RENT_VAULT = key('MagicVau1t999999999999999999999999999999999')
const SLOT_HASHES = key('SysvarS1otHashes111111111111111111111111111')

const u64 = (n: bigint) => {
  const b = Buffer.alloc(8)
  new DataView(b.buffer, b.byteOffset).setBigUint64(0, n, true)
  return b
}
const i16 = (n: number) => Buffer.from([n & 255, (n >> 8) & 255])
const pda = (seeds: (Buffer | Uint8Array)[], program = PROGRAM) => PublicKey.findProgramAddressSync(seeds, program)[0]

export const arenaAddress = (id: bigint) => pda([Buffer.from('arena'), u64(id)])
export const scenarioAddress = (id: number) => pda([Buffer.from('scenario'), Buffer.from([id])])
export const crownAddress = (arena: PublicKey, round: bigint) => pda([Buffer.from('crown'), arena.toBuffer(), u64(round)])

/** First 8 bytes of sha256("global:<name>"), as in the program's interface file. */
export const DISCRIMINATORS = {
  join_free: [46, 81, 155, 84, 197, 231, 117, 116],
  start: [62, 15, 117, 236, 47, 1, 89, 139],
  rebalance: [108, 158, 77, 9, 210, 52, 88, 62],
  settle: [175, 42, 185, 87, 144, 131, 102, 212],
  next_round: [71, 165, 58, 85, 228, 54, 16, 73],
}
type Name = keyof typeof DISCRIMINATORS

/** Flags: s = signer, w = writable. An omitted optional account is the program's own address. */
const build = (name: Name, args: Buffer[], accounts: [PublicKey, string?][]) =>
  new TransactionInstruction({
    programId: PROGRAM,
    data: Buffer.concat([Buffer.from(DISCRIMINATORS[name]), ...args]),
    keys: accounts.map(([pubkey, flags = '']) => ({ pubkey, isSigner: flags.includes('s'), isWritable: flags.includes('w') })),
  })

export const joinFree = (player: PublicKey, arena: PublicKey, s: Strategy) =>
  build('join_free', [i16(s.loBps), i16(s.hiBps), i16(s.tier)], [[player, 's'], [arena, 'w']])

export const start = (payer: PublicKey, arena: PublicKey, round: bigint, scenario: number) =>
  build('start', [Buffer.from([scenario])], [
    [payer, 'sw'],
    [arena, 'w'],
    [scenario ? scenarioAddress(scenario) : PROGRAM],
    [pda([Buffer.from('crank'), arena.toBuffer(), Buffer.concat([u64(round), Buffer.alloc(24)])], HYDRA), 'w'],
    [RENT_VAULT, 'w'],
    [MAGIC],
    [HYDRA],
    [VRF_QUEUE, 'w'],
    [pda([Buffer.from('identity')])],
    [VRF],
    [SLOT_HASHES],
    [SystemProgram.programId],
  ])

export const rebalance = (signer: PublicKey, arena: PublicKey, loBps: number, hiBps: number) =>
  build('rebalance', [i16(loBps), i16(hiBps)], [[signer, 's'], [arena, 'w']])

export const settle = (arena: PublicKey, crank: string) =>
  build('settle', [], [
    [arena, 'w'],
    [key(crank), 'w'],
    [RENT_VAULT, 'w'],
    [HYDRA],
    [pda([Buffer.from('magic-fee-vault'), VALIDATOR.toBuffer()], DELEGATION), 'w'],
    [MAGIC],
    [MAGIC_CONTEXT, 'w'],
  ])

export const nextRound = (arena: PublicKey) => build('next_round', [], [[arena, 'w']])

