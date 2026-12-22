// web3.js v1 expects a global Buffer; this module must be imported before it.
import { Buffer } from 'buffer'
globalThis.Buffer ??= Buffer as unknown as typeof globalThis.Buffer
