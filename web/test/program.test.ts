import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Keypair } from '@solana/web3.js'
import * as program from '../src/program.ts'

const idl = JSON.parse(readFileSync(new URL('../../target/idl/ysen.json', import.meta.url), 'utf8'))
const me = Keypair.generate().publicKey
const arena = program.arenaAddress(1n)
const built = {
  join_free: program.joinFree(me, arena, { loBps: -10, hiBps: 10, tier: 5 }),
  start: program.start(me, arena, 1n, 1),
  rebalance: program.rebalance(me, arena, -10, 10),
  settle: program.settle(arena, me.toBase58()),
  next_round: program.nextRound(arena),
}
const SIZE: Record<string, number> = { u8: 1, u16: 2, i16: 2, u64: 8 }

for (const [name, ix] of Object.entries(built))
  test(`${name} matches the program interface`, { skip: !idl.instructions.length && 'the interface file is empty' }, () => {
    const spec = idl.instructions.find((i: any) => i.name === name)
    assert.ok(spec, 'missing from the interface')
    assert.equal(idl.address, ix.programId.toBase58())
    assert.deepEqual([...ix.data.subarray(0, 8)], spec.discriminator)
    assert.equal(ix.data.length, 8 + spec.args.reduce((n: number, a: any) => n + SIZE[a.type], 0))
    assert.deepEqual(
      ix.keys.map((k) => [k.isSigner, k.isWritable]),
      spec.accounts.map((a: any) => [!!a.signer, !!a.writable]),
      spec.accounts.map((a: any) => a.name).join(', '),
    )
    spec.accounts.forEach((a: any, i: number) => a.address && assert.equal(ix.keys[i].pubkey.toBase58(), a.address, a.name))
  })
