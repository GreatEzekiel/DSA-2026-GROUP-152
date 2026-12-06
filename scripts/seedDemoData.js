import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { Roles } from "../src/application/accessControl.js";
import { createTicketingService } from "../src/application/ticketingService.js";
import { createFileRepository } from "../src/infrastructure/fileRepository.js";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATA_FILE = path.resolve(scriptDirectory, "../data/store.json");
const DEMO_ACTOR = { role: Roles.OPERATOR, actorId: "eventpulse-demo-seeder" };
const DAY_MS = 24 * 60 * 60 * 1000;

const EVENT_SERIES = [
  {
    name: "Live Sessions",
    venueIndex: 0,
    tiers: [
      { name: "General", priceCents: 250000, capacity: 240 },
      { name: "VIP", priceCents: 750000, capacity: 40 },
    ],
  },
  {
    name: "Arts Festival",
    venueIndex: 1,
    tiers: [
      { name: "Standard", priceCents: 150000, capacity: 300 },
      { name: "Premium", priceCents: 500000, capacity: 80 },
    ],
  },
  {
    name: "Food and Music Fair",
    venueIndex: 2,
    tiers: [
      { name: "Day pass", priceCents: 100000, capacity: 180 },
      { name: "All access", priceCents: 300000, capacity: 50 },
    ],
  },
  {
    name: "Comedy Night",
    venueIndex: 0,
    tiers: [
      { name: "General", priceCents: 90000, capacity: 200 },
      { name: "VIP", priceCents: 250000, capacity: 30 },
    ],
  },
  {
    name: "Tech Summit",
    venueIndex: 1,
    tiers: [
      { name: "Standard", priceCents: 350000, capacity: 500 },
      { name: "Executive", priceCents: 900000, capacity: 80 },
    ],
  },
  {
    name: "Wellness Retreat",
    venueIndex: 2,
    tiers: [
      { name: "Day pass", priceCents: 120000, capacity: 180 },
      { name: "Weekend pass", priceCents: 400000, capacity: 45 },
    ],
  },
  {
    name: "Design Market",
    venueIndex: 0,
    tiers: [
      { name: "Entry", priceCents: 50000, capacity: 400 },
      { name: "Workshop pass", priceCents: 150000, capacity: 60 },
    ],
  },
  {
    name: "Film Showcase",
    venueIndex: 1,
    tiers: [
      { name: "Single screening", priceCents: 75000, capacity: 250 },
      { name: "Festival pass", priceCents: 275000, capacity: 50 },
    ],
  },
  {
    name: "Cultural Parade",
    venueIndex: 2,
    tiers: [
      { name: "General", priceCents: 50000, capacity: 700 },
      { name: "Family pass", priceCents: 180000, capacity: 150 },
    ],
  },
  {
    name: "Startup Mixer",
    venueIndex: 0,
    tiers: [
      { name: "General", priceCents: 100000, capacity: 300 },
      { name: "Founder pass", priceCents: 300000, capacity: 70 },
    ],
  },
];

const DEMO_CITIES = [
  { name: "Lagos", venues: ["Freedom Park", "Terra Kulture", "Muri Okunola Park"] },
  { name: "Abuja", venues: ["Jabi Lake Park", "Arts and Culture Centre", "Millennium Park"] },
  { name: "Ibadan", venues: ["Agodi Gardens", "Cocoa House", "Mapo Hall"] },
  { name: "Port Harcourt", venues: ["Isaac Boro Park", "Pleasure Park", "Aztech Arcum"] },
  { name: "Enugu", venues: ["Michael Okpara Square", "Polo Park", "Ngwo Pine Forest"] },
  { name: "Benin City", venues: ["Samuel Ogbemudia Stadium", "Ogba Zoo", "Ugbowo"] },
  { name: "Kano", venues: ["Sani Abacha Stadium", "Gidan Makama Museum", "Ado Bayero Mall"] },
  { name: "Calabar", venues: ["U.J. Esuene Stadium", "Marina Resort", "Cultural Centre"] },
  { name: "Jos", venues: ["Rayfield Resort", "Jos Museum", "Hill Station"] },
  { name: "Owerri", venues: ["Ndubuisi Kanu Square", "Concorde Hotel", "Owerri Mall"] },
  { name: "Akure", venues: ["The Dome", "Idanre Hills", "Alagbaka GRA"] },
  { name: "Ilorin", venues: ["Sobi FM Arena", "Metropolitan Square", "University of Ilorin"] },
  { name: "Uyo", venues: ["Ibom Hall", "Godswill Akpabio Stadium", "Unity Park"] },
  { name: "Maiduguri", venues: ["Ramat Square", "University of Maiduguri", "Shehu's Palace"] },
  { name: "Sokoto", venues: ["Shehu Kangiwa Square", "Usmanu Danfodiyo University", "Sultan's Palace"] },
  { name: "Minna", venues: ["Bako Kontagora Stadium", "Justice Idris Legbo Kutigi Centre", "Bosso Estate"] },
  { name: "Makurdi", venues: ["IBB Square", "Benue Hotels", "University of Agriculture"] },
  { name: "Ado-Ekiti", venues: ["Fajuyi Park", "Ekiti Parapo Pavilion", "Afe Babalola University"] },
  { name: "Awka", venues: ["Ekwueme Square", "Alex Ekwueme Library", "Unizik Auditorium"] },
  { name: "Yenagoa", venues: ["Ox-Bow Lake Pavilion", "Yenagoa City Centre", "Peace Park"] },
];

const DEMO_EVENTS = DEMO_CITIES.flatMap((city, cityIndex) =>
  EVENT_SERIES.map((series, seriesIndex) => ({
    title:
      city.name === "Abuja" && series.name === "Arts Festival"
        ? "[Demo] Abuja Arts Festival"
        : city.name === "Ibadan" && series.name === "Food and Music Fair"
          ? "[Demo] Ibadan Food and Music Fair"
          : `[Demo] ${city.name} ${series.name}`,
    city: city.name,
    venue: city.venues[series.venueIndex],
    daysFromNow: 30 + cityIndex * 3 + seriesIndex * 2,
    tiers: series.tiers,
  }))
);

export async function seedDemoData(
  dataFile = process.env.DATA_FILE ?? DEFAULT_DATA_FILE
) {
  const repository = createFileRepository({ filePath: dataFile });
  await repository.load();
  const existingEvents = repository.listEvents();
  const demoTitles = new Set(DEMO_EVENTS.map((event) => event.title));

  if (existingEvents.some((event) => !demoTitles.has(event.title))) {
    throw new Error(
      "Demo data was not added because this event file already contains non-demo events."
    );
  }

  const service = createTicketingService({ repository });
  for (const demoEvent of DEMO_EVENTS) {
    let event = repository
      .listEvents()
      .find((existing) => existing.title === demoEvent.title);
    if (!event) {
      event = await service.createEvent(
        {
          title: demoEvent.title,
          city: demoEvent.city,
          venue: demoEvent.venue,
          startsAt: new Date(
            Date.now() + demoEvent.daysFromNow * DAY_MS
          ).toISOString(),
          published: true,
        },
        { actor: DEMO_ACTOR }
      );
    }

    const existingTierNames = new Set(
      repository.listTiersByEvent(event.id).map((tier) => tier.name)
    );
    for (const tier of demoEvent.tiers) {
      if (!existingTierNames.has(tier.name)) {
        await service.addTicketTier(event.id, tier, { actor: DEMO_ACTOR });
      }
    }

    if (!event.published) {
      await service.publishEvent(event.id, { actor: DEMO_ACTOR });
    }
  }

  return DEMO_EVENTS.map((event) => event.title);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const seededTitles = await seedDemoData();
    console.log(
      `Demo catalog ready: ${seededTitles.length} events, each with ticket options.`
    );
    console.log(`Data file: ${path.resolve(process.env.DATA_FILE ?? DEFAULT_DATA_FILE)}`);
    console.log("Restart the API server to load the seeded catalog.");
  } catch (error) {
    console.error(`Could not seed demo events: ${error.message}`);
    process.exitCode = 1;
  }
}
