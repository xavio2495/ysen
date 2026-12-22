// Devnet tools.
//   setup                 create and delegate free arena 1, publish the recorded paths
//   round [scenario] [half-width bps] [fee tier]
//                         play one guest round from an unfunded key and check every state
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import type { Tier } from '../packages/scorer/src/index.ts'
import {
  Connection, Keypair, PublicKey, sendAndConfirmTransaction, SystemProgram, Transaction, TransactionInstruction,
} from '@solana/web3.js'
import { type Arena, decodeArena, FINISHED, LIVE, LOBBY, PLAYER, VOID } from '../web/src/arena.ts'
import {
  arenaAddress, crownAddress, joinFree, nextRound, PROGRAM, rebalance, scenarioAddress, settle, start,
} from '../web/src/program.ts'
import { replay } from '../web/src/replay.ts'

const base = new Connection('https://api.devnet.solana.com', 'confirmed')
const rollup = new Connection('https://devnet-as.magicblock.app', 'confirmed')
const DELEGATION = new PublicKey('DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh')
const LOADER = new PublicKey('BPFLoaderUpgradeab1e11111111111111111111111')
const ARENA_ID = 1n
const arena = arenaAddress(ARENA_ID)
const root = new URL('..', import.meta.url).pathname
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const json = (path: string) => JSON.parse(readFileSync(root + path, 'utf8'))

const pda = (program: PublicKey, ...seeds: (string | Uint8Array)[]) =>
  PublicKey.findProgramAddressSync(seeds.map((s) => Buffer.from(s as string)), program)[0]
const int = (n: bigint | number, bytes: number) => {
  const b = Buffer.alloc(bytes)
  b.writeUIntLE(Number(n), 0, Math.min(bytes, 6))
  return b
}

/** Builds an instruction from the IDL; `accounts` in IDL order. */
function ix(name: string, args: Buffer[], accounts: PublicKey[]) {
  const def = json('target/idl/ysen.json').instructions.find((i: { name: string }) => i.name === name)
  if (def.accounts.length !== accounts.length) throw new Error(`${name} takes ${def.accounts.length} accounts`)
  return new TransactionInstruction({
    programId: PROGRAM,
    data: Buffer.concat([Buffer.from(def.discriminator), ...args]),
    keys: accounts.map((pubkey, i) => ({ pubkey, isSigner: !!def.accounts[i].signer, isWritable: !!def.accounts[i].writable })),
  })
}

async function setup() {
  const wallet = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(`${homedir()}/.config/solana/ysen-devnet.json`, 'utf8'))))
  const me = wallet.publicKey
  const send = async (label: string, ...ixs: TransactionInstruction[]) =>
    console.log(label, await sendAndConfirmTransaction(base, new Transaction().add(...ixs), [wallet]))

  let info = await base.getAccountInfo(arena)
  if (!info) {
    const escrow = pda(DELEGATION, 'balance', arena.toBytes(), Uint8Array.of(255))
    await send('create_arena', ix('create_arena', [int(ARENA_ID, 8), int(0, 8), int(150, 2), int(40, 8)], [me, arena, escrow, SystemProgram.programId]))
    info = await base.getAccountInfo(arena)
  }
  if (info!.owner.equals(PROGRAM))
    await send('delegate_arena', ix('delegate_arena', [], [
      me, pda(PROGRAM, 'buffer', arena.toBytes()), pda(DELEGATION, 'delegation', arena.toBytes()),
      pda(DELEGATION, 'delegation-metadata', arena.toBytes()), arena, PROGRAM, DELEGATION, SystemProgram.programId,
    ]))

  for (const [i, file] of ['crash', 'squeeze', 'chop'].entries()) {
    const id = i + 1
    const s = json(`packages/scorer/scenarios/${file}.json`)
    const at = scenarioAddress(id)
    if (!(await base.getAccountInfo(at)))
      await send(`create_scenario ${file}`, ix('create_scenario', [int(id, 1), Buffer.from(s.name.padEnd(32, '\0')), int(s.recordedAt, 8)], [
        me, at, PROGRAM, pda(LOADER, PROGRAM.toBytes()), SystemProgram.programId,
      ]))
    for (let offset = 0; offset < s.prices.length; offset += 100) {
      const part = s.prices.slice(offset, offset + 100).map((p: number) => int(p, 8))
      await send(`write_scenario ${file} ${offset}`, ix('write_scenario', [int(offset, 2), int(part.length, 4), ...part], [me, at]))
    }
  }
}

async function read(): Promise<Arena> {
  const info = await rollup.getAccountInfo(arena)
  if (!info) throw new Error('arena is not on the rollup')
  return decodeArena(info.data)
}

/** Every total in the account must equal the scorer's own. */
function check(a: Arena) {
  const { ticks, costs } = replay(a)
  const last = ticks.at(-1)!
  if (a.tickCount < 2) return
  a.seats.forEach((s, i) => {
    const mine = last.seats[i]
    if (mine.fees !== s.fees || mine.lvr !== s.lvr || costs[i] !== s.cost || mine.score !== s.score)
      throw new Error(`seat ${i} differs at tick ${a.tickCount - 1}`)
  })
  if (last.benchFees !== a.benchFees || last.benchLvr !== a.benchLvr) throw new Error('benchmark differs')
}

async function round(scenario: number, width: number, tier: Tier) {
  const guest = Keypair.generate()
  const send = async (label: string, ix: TransactionInstruction) => {
    const tx = new Transaction({ feePayer: guest.publicKey, ...(await rollup.getLatestBlockhash()) }).add(ix)
    const t = Date.now()
    console.log(label, await sendAndConfirmTransaction(rollup, tx, [guest]), `${Date.now() - t} ms`)
  }
  let a = await read()
  if (a.status === FINISHED || a.status === VOID) {
    await send('next_round', nextRound(arena))
    a = await read()
  }
  if (a.status !== LOBBY) throw new Error(`arena is busy, status ${a.status}`)
  console.log('guest SOL', await base.getBalance(guest.publicKey))
  await send('join_free', joinFree(guest.publicKey, arena, { loBps: -width, hiBps: width, tier }))
  const began = Date.now()
  await send('start', start(guest.publicKey, arena, a.round, scenario))
  let states = 0, seen = -1, moved = false, liveAt = 0
  while (true) {
    await sleep(150)
    a = await read()
    if (a.status === LIVE && !liveAt) console.log('randomness after', (liveAt = Date.now()) - began, 'ms')
    if (a.tickCount !== seen && a.tickCount > 1) {
      check(a)
      states++
      seen = a.tickCount
    }
    if (!moved && a.tickCount >= a.ticksTotal / 2) {
      moved = true
      await send('rebalance', rebalance(guest.publicKey, arena, -width, width))
    }
    if (a.status === LIVE && a.tickCount === a.ticksTotal) break
    if (Date.now() - began > a.ticksTotal * 400 * 1.5 + 30_000) throw new Error(`stalled at tick ${a.tickCount}, status ${a.status}`)
  }
  console.log(`${a.ticksTotal} prices in ${(Date.now() - liveAt) / 1000} s; ${states} states equal the scorer exactly`)
  await send('settle', settle(arena, a.crank))
  a = await read()
  const result = a.history[Number(a.round % 8n)]
  const bp = (n: bigint) => (Number(n) / 1e11).toFixed(3)
  a.seats.forEach((s, i) => console.log(`seat ${i} kind ${s.kind} fees ${bp(s.fees)} lvr ${bp(s.lvr)} cost ${bp(s.cost)} score ${bp(s.score)} bp`))
  console.log('winner seat', result.winnerSeat, result.winnerKind === PLAYER ? 'player' : 'house')
  if (result.winnerKind !== PLAYER) return
  const crown = crownAddress(arena, a.round)
  for (let i = 0; i < 20; i++) {
    const asset = await base.getAccountInfo(crown)
    if (asset) return console.log('Crown', crown.toBase58(), asset.data.length, 'bytes, owned by', asset.owner.toBase58())
    await sleep(1500)
  }
  throw new Error(`no Crown at ${crown.toBase58()}`)
}

const [command, scenario = '0', width = '7', tier = '5'] = process.argv.slice(2)
if (command === 'setup') await setup()
else if (command === 'round') await round(Number(scenario), Number(width), Number(tier) as Tier)
else console.log('usage: node scripts/devnet.ts setup | round [scenario] [width] [tier]')
process.exit()
