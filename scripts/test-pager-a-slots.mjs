import assert from "node:assert/strict"
import { pagerASlots } from "../components/ui/pager-a-slots.ts"

function slots(page, pages, compact) {
  return pagerASlots(page, pages, compact)
}

assert.deepEqual(slots(1, 1, true), [1])
assert.deepEqual(slots(1, 4, true), [1, 2, 3, 4])
assert.deepEqual(slots(4, 4, true), [1, 2, 3, 4])
assert.deepEqual(slots(1, 5, true), [1, 2, "gap", 5])
assert.deepEqual(slots(2, 5, true), [1, 2, "gap", 5])
assert.deepEqual(slots(3, 5, true), [1, "gap", 3, "gap", 5])
assert.deepEqual(slots(4, 5, true), [1, "gap", 4, 5])
assert.deepEqual(slots(5, 5, true), [1, "gap", 4, 5])
assert.deepEqual(slots(1, 10, true), [1, 2, "gap", 10])
assert.deepEqual(slots(2, 12, true), [1, 2, "gap", 12])
assert.deepEqual(slots(6, 12, true), [1, "gap", 6, "gap", 12])
assert.deepEqual(slots(11, 12, true), [1, "gap", 11, 12])
assert.deepEqual(slots(12, 12, true), [1, "gap", 11, 12])
assert.deepEqual(slots(1, 99, true), [1, 2, "gap", 99])
assert.deepEqual(slots(50, 99, true), [1, "gap", 50, "gap", 99])
assert.deepEqual(slots(98, 99, true), [1, "gap", 98, 99])

assert.deepEqual(slots(1, 7, false), [1, 2, 3, 4, 5, 6, 7])
assert.deepEqual(slots(1, 12, false), [1, 2, 3, 4, "gap", 12])
assert.deepEqual(slots(6, 12, false), [1, "gap", 5, 6, 7, "gap", 12])
assert.deepEqual(slots(12, 12, false), [1, "gap", 9, 10, 11, 12])

console.log("pagerASlots compact and desktop contracts ok")
