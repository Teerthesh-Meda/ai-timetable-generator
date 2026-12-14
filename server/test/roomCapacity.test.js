import test from "node:test";
import assert from "node:assert/strict";
import { validateRoomCapacity } from "../src/controllers/roomController.js";

test("unknown lab and seminar capacity is stored as null without inventing a value", () => {
  const lab = { roomType: "Laboratory", capacity: null, capacityKnown: false };
  const seminar = { roomType: "Seminar Hall", capacity: 45, capacityKnown: false };
  assert.equal(validateRoomCapacity(lab), null);
  assert.equal(validateRoomCapacity(seminar), null);
  assert.equal(lab.capacity, null);
  assert.equal(seminar.capacity, null);
});

test("a capacity of one is verified only when explicitly marked known", () => {
  const placeholder = { roomType: "Laboratory", capacity: 1, capacityKnown: false };
  const known = { roomType: "Laboratory", capacity: 1, capacityKnown: true };
  assert.equal(validateRoomCapacity(placeholder), null);
  assert.equal(placeholder.capacity, null);
  assert.equal(validateRoomCapacity(known), null);
  assert.equal(known.capacity, 1);
  assert.match(validateRoomCapacity({ roomType: "Seminar Hall", capacity: null, capacityKnown: true }), /positive integer/);
});
