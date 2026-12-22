import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { PublicKey } from '@solana/web3.js'
import { ARENA_SIZE, decodeArena, decodeScenario } from '../src/arena.ts'

// Lays bytes out from the Rust structs themselves, so a changed account layout fails here.
const rust = readFileSync(new URL('../../programs/ysen/src/state.rs', import.meta.url), 'utf8')
const consts: Record<string, number> = {}
for (const [, name, value] of rust.matchAll(/const (\w+): \w+ = (\d+);/g)) consts[name] = Number(value)
const structs: Record<string, [string, string][]> = {}
for (const [, name, body] of rust.matchAll(/pub struct (\w+) \{([^}]+)\}/g))
  structs[name] = [...body.matchAll(/pub (\w+): ([^,\n]+),/g)].map(([, f, t]) => [f, t])

const SIZE: Record<string, number> = { u8: 1, u16: 2, i16: 2, u64: 8, i64: 8, Pubkey: 32 }
const camel = (s: string) => s.replace(/_(\w)/g, (_, c) => c.toUpperCase())

/** Fills `out` with a distinct value per field and returns what a decoder should read back. */
function fill(type: string, out: number[], next: () => number): unknown {
  const array = type.match(/^\[(\w+); (\w+)\]$/)
  if (array) return Array.from({ length: consts[array[2]] ?? Number(array[2]) }, () => fill(array[1], out, next))
  if (structs[type]) {
    const start = out.length
    const value = Object.fromEntries(structs[type].map(([f, t]) => [camel(f), fill(t, out, next)]))
    assert.equal((out.length - start) % 8, 0, `${type} has trailing padding`)
    return value
  }
  const size = SIZE[type]
  assert.ok(size, `unknown Rust type ${type}`)
  if (type !== 'Pubkey') assert.equal(out.length % size, 0, `implicit padding before a ${type}`)
  const n = next()
  const bytes = Buffer.alloc(size)
  if (type === 'Pubkey') {
    bytes.writeUInt32LE(n)
    out.push(...bytes)
    return new PublicKey(bytes).toBase58()
  }
  bytes.writeUIntLE(size === 1 ? n % 251 : n, 0, Math.min(size, 6))
  out.push(...bytes)
  return size === 8 ? BigInt(n) : size === 1 ? n % 251 : n
}

function build(type: string) {
  let n = 0
  const out: number[] = Array(8).fill(0)
  const expected = fill(type, out, () => ++n) as any
  return { data: Uint8Array.from(out), expected }
}

test('Arena decodes every field at the offset the Rust struct puts it', () => {
  const { data, expected } = build('Arena')
  assert.equal(data.length, ARENA_SIZE)
  // Counts bound the lists, so give them real values.
  const count = (field: string, value: number) => {
    let at = 8
    for (const [f, t] of structs.Arena) {
      if (f === field) break
      const a = t.match(/^\[(\w+); (\w+)\]$/)
      at += a ? SIZE[a[1]] * (consts[a[2]] ?? Number(a[2])) : SIZE[t]
    }
    new DataView(data.buffer).setUint16(at, value, true)
  }
  count('tick_count', 450)
  data[data.length - 450 * 8 - 8 * 72 - 6 * 160 - 2] = 6 // seat_count
  const got = decodeArena(data) as any
  Object.assign(expected, { tickCount: 450, seatCount: 6, seed: Uint8Array.from(expected.seed) })
  for (const s of expected.seats) {
    s.tier = s.tierBps
    delete s.tierBps
    delete s.Pad
  }
  assert.deepEqual(got, expected)
})

test('Scenario decodes', () => {
  const { data, expected } = build('Scenario')
  new DataView(data.buffer).setUint16(40, 450, true)
  data.set(new TextEncoder().encode('crash'.padEnd(32, '\0')), 56)
  assert.deepEqual(decodeScenario(data), {
    id: expected.id, name: 'crash', recordedAt: Number(expected.recordedAt), prices: expected.prices,
  })
})

test('a short account is refused', () => assert.throws(() => decodeArena(new Uint8Array(100)), /expected 5424/))
