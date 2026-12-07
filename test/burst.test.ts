import { test } from "node:test";
import { strict as assert } from "node:assert";
import { BurstCounter, burstLabel, describeBurst, FLASH_CLASS, FLASH_MS } from "../src/capture/burst";

test("the counter starts at zero", () => {
	assert.equal(new BurstCounter().value, 0);
});

test("every frame increments the counter", () => {
	const counter = new BurstCounter();
	assert.equal(counter.increment(), 1);
	assert.equal(counter.increment(), 2);
	assert.equal(counter.value, 2);
});

test("clearing the session resets the counter", () => {
	const counter = new BurstCounter();
	counter.increment();
	counter.reset();
	assert.equal(counter.value, 0);
	assert.equal(counter.increment(), 1);
});

test("the counter is described in the singular and the plural", () => {
	assert.equal(describeBurst(0), "no shots yet");
	assert.equal(describeBurst(1), "1 shot");
	assert.equal(describeBurst(7), "7 shots");
});

test("the burst label carries both the session count and the file total", () => {
	assert.equal(burstLabel(3, "№12"), "Burst 3 · №12");
});

test("the flash is a class and a duration, not an inline style", () => {
	// a `.style.*` assignment is what obsidianmd/no-static-styles-assignment rejects
	assert.equal(FLASH_CLASS, "cc-flash");
	assert.ok(FLASH_MS > 0 && FLASH_MS < 500, "a flash longer than half a second is a flicker, not feedback");
});
