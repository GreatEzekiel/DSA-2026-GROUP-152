import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Roles } from "../src/application/accessControl.js";
import { createTicketingService } from "../src/application/ticketingService.js";
import { createFileRepository } from "../src/infrastructure/fileRepository.js";
import { seedDemoData } from "../scripts/seedDemoData.js";

describe("Demo event catalog", () => {
  const tempDirs = [];

  after(async () => {
    await Promise.all(
      tempDirs.map((directory) =>
        fs.rm(directory, { recursive: true, force: true })
      )
    );
  });

  it("adds published events and ticket choices idempotently", async () => {
    const directory = await fs.mkdtemp(
      path.join(os.tmpdir(), "eventpulse-demo-seed-")
    );
    tempDirs.push(directory);
    const dataFile = path.join(directory, "store.json");

    const titles = await seedDemoData(dataFile);
    await seedDemoData(dataFile);

    const repository = createFileRepository({ filePath: dataFile });
    await repository.load();
    const events = repository.listEvents();
    assert.equal(events.length, titles.length);
    assert.equal(events.length, 200);
    assert.equal(new Set(events.map((event) => event.title)).size, 200);
    assert.ok(events.every((event) => event.published));
    assert.ok(
      events.every((event) => repository.listTiersByEvent(event.id).length >= 2)
    );
    assert.ok(
      repository
        .listTiersByEvent(events[0].id)
        .every((tier) => Number.isSafeInteger(tier.priceCents))
    );
  });

  it("preserves an existing non-demo catalog", async () => {
    const directory = await fs.mkdtemp(
      path.join(os.tmpdir(), "eventpulse-existing-catalog-")
    );
    tempDirs.push(directory);
    const dataFile = path.join(directory, "store.json");
    const repository = createFileRepository({ filePath: dataFile });
    await repository.load();
    const service = createTicketingService({ repository });
    await service.createEvent(
      {
        title: "Existing organizer event",
        city: "Lagos",
        startsAt: "2030-01-01T10:00:00.000Z",
        published: true,
      },
      { actor: { role: Roles.OPERATOR, actorId: "operator-test" } }
    );

    await assert.rejects(seedDemoData(dataFile), /non-demo events/);
    assert.equal(repository.listEvents().length, 1);
  });
});
