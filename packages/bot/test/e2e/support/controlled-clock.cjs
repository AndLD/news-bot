// @ts-check
'use strict'
// The clock of the process under an end-to-end spec (stack §4). The spec preloads this file (`node --require`), so the built process runs
// unchanged while every reading of the time in it (the injected Clock, the scheduler, the libraries) goes through `Date`, which this file
// replaces: the time starts at E2E_CLOCK_START, flows at the real pace, and moves when the spec sets it over the IPC channel of the process.
// Timers keep the real time: a timer already set is not shortened when the clock jumps, so a spec sets the clock a little before the moment it
// waits for. The message names are mirrored in bot-process.ts.

const RealDate = Date
const seed = process.env['E2E_CLOCK_START']
let offset = 0

/** @param {number} at the time to show now, in milliseconds since the epoch */
function setNow(at) {
  if (!Number.isFinite(at)) {
    throw new Error(`The controlled clock cannot be set to ${String(at)}`)
  }
  offset = at - RealDate.now()
}

const now = () => RealDate.now() + offset

if (seed !== undefined) {
  setNow(RealDate.parse(seed))
}

globalThis.Date = new Proxy(RealDate, {
  construct: (target, args, newTarget) => Reflect.construct(target, args.length === 0 ? [now()] : args, newTarget),
  apply: () => new RealDate(now()).toString(),
  get: (target, property, receiver) => (property === 'now' ? now : Reflect.get(target, property, receiver))
})

if (process.send) {
  const send = process.send.bind(process)
  process.on('message', (/** @type {{ type?: unknown, at?: unknown }} */ message) => {
    if (message.type === 'e2e-clock:set' && typeof message.at === 'number') {
      setNow(message.at)
      send({ type: 'e2e-clock:now', at: now() })
    } else if (message.type === 'e2e-clock:read') {
      send({ type: 'e2e-clock:now', at: now() })
    }
  })
  // The channel must not keep the process alive: the process ends as it would in production
  process.channel?.unref()
}
