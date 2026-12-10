import { MongoClient, type Db } from "mongodb";

/**
 * Server-only storage configuration.
 *
 * The app expects a hosted MongoDB connection string. There is deliberately no
 * client-side database picker and no localhost fallback: `MONGODB_URI` is set
 * once by the operator, and users never see or choose the backing store.
 */
function storageConfig() {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error(
      "MONGODB_URI is not configured. Set it to your hosted MongoDB connection string.",
    );
  }
  const isLocal =
    /^mongodb(?:\+srv)?:\/\/(?:[^@/]*@)?(?:localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(?::|\/|$)/i.test(
      uri,
    );
  const isProductionBuild =
    process.env.NEXT_PHASE === "phase-production-build";
  if (
    process.env.NODE_ENV === "production" &&
    !isProductionBuild &&
    isLocal &&
    process.env.ALLOW_LOCAL_MONGODB !== "1"
  ) {
    throw new Error(
      "MONGODB_URI points at localhost. Use a hosted MongoDB connection string in production, or set ALLOW_LOCAL_MONGODB=1 for a deliberate local deployment.",
    );
  }
  return {
    uri,
    dbName: process.env.MONGODB_DB?.trim() || "koda_harness",
  };
}

const globalForMongo = globalThis as unknown as {
  kodaMongoClient?: Promise<MongoClient>;
  kodaMongoUri?: string;
  kodaSeedPromise?: Promise<void>;
};

export function getMongoClient() {
  const config = storageConfig();
  if (
    !globalForMongo.kodaMongoClient ||
    globalForMongo.kodaMongoUri !== config.uri
  ) {
    globalForMongo.kodaMongoUri = config.uri;
    const client = new MongoClient(config.uri, {
      appName: "koda",
      serverSelectionTimeoutMS: 8_000,
      connectTimeoutMS: 10_000,
      maxPoolSize: 10,
      retryWrites: true,
    });
    globalForMongo.kodaMongoClient = client.connect().catch((error) => {
      globalForMongo.kodaMongoClient = undefined;
      globalForMongo.kodaMongoUri = undefined;
      throw error;
    });
  }
  return globalForMongo.kodaMongoClient;
}

export async function getDb(): Promise<Db> {
  const config = storageConfig();
  const client = await getMongoClient();
  return client.db(config.dbName);
}

const SEED_AT = new Date("2026-11-18T09:00:00.000Z");

function seedSlug(value: string) {
  return Buffer.from(`${value}:${SEED_AT.getTime()}`).toString("base64url");
}

async function seed() {
  const db = await getDb();

  await Promise.all([
    db.collection("chats").createIndex({ slug: 1 }, { unique: true }),
    db.collection("chats").createIndex({ workspace: 1, updatedAt: -1 }),
    db.collection("projects").createIndex({ workspace: 1, name: 1 }),
    db.collection("projects").createIndex({ workspace: 1, order: 1 }),
    db.collection("memories").createIndex({ createdAt: -1 }),
    db.collection("memories").createIndex({ scope: 1, ownerId: 1 }),
    db.collection("notifications").createIndex({ createdAt: -1 }),
    db.collection("workspaces").createIndex({ name: 1 }, { unique: true }),
    db.collection("artifacts").createIndex({ workspace: 1, order: 1 }),
    db.collection("artifacts").createIndex({ workspace: 1, updatedAt: -1 }),
    db.collection("artifactGroups").createIndex({ workspace: 1, order: 1 }),
    db.collection("mcpServers").createIndex({ id: 1 }, { unique: true }),
    db.collection("skills").createIndex({ id: 1 }, { unique: true }),
    db.collection("skills").createIndex({ scope: 1, ownerId: 1 }),
    db.collection("agents").createIndex({ tags: 1 }),
  ]);

  if ((await db.collection("workspaces").countDocuments()) === 0) {
    await db.collection("workspaces").insertMany([
      {
        name: "The Place",
        slug: "the-place",
        image: "/workspaces/the-place.png",
        createdAt: SEED_AT,
      },
      {
        name: "NetGoat OSS",
        slug: "netgoat-oss",
        image: "/workspaces/netgoat-oss.png",
        createdAt: SEED_AT,
      },
    ]);
  }

  await db.collection("workspaces").updateOne(
    { name: "The Place" },
    { $set: { image: "/workspaces/the-place.png" } },
  );
  await db.collection("workspaces").updateOne(
    { name: "NetGoat OSS" },
    { $set: { image: "/workspaces/netgoat-oss.png" } },
  );

  if ((await db.collection("projects").countDocuments()) === 0) {
    await db.collection("projects").insertOne({
      name: "Koda Harness",
      workspace: "The Place",
      createdAt: SEED_AT,
    });
    await db.collection("projects").insertOne({
      name: "NetGoat OSS",
      workspace: "NetGoat OSS",
      createdAt: SEED_AT,
    });

    if ((await db.collection("chats").countDocuments()) === 0) {
      await db.collection("chats").insertOne({
        slug: seedSlug("frontend"),
        title: "Frontend",
        emoji: "🐐",
        workspace: "The Place",
        messages: [
          {
            id: "seed-user-1",
            role: "user",
            text: "Help me review the frontend.",
            createdAt: SEED_AT,
          },
          {
            id: "seed-assistant-1",
            role: "assistant",
            text: "Sure — I saved this conversation to your workspace. Ask me anything and I’ll keep the thread here.",
            createdAt: SEED_AT,
          },
        ],
        createdAt: SEED_AT,
        updatedAt: SEED_AT,
      });
    }
  }

  if ((await db.collection("memories").countDocuments()) === 0) {
    await db.collection("memories").insertMany([
      {
        title: "Prefers concise, code-first answers",
        summary: "Prefers concise answers with a code-first explanation.",
        details:
          "When explaining implementation work, lead with the code or the smallest concrete change, then add only the context needed to apply it. Keep prose tight and avoid restating the prompt.",
        text: "Prefers concise answers with a code-first explanation.",
        kind: "preference",
        tags: ["communication", "code", "style"],
        confidence: 1,
        source: "Workspace seed",
        pinned: true,
        useCount: 0,
        date: "2026-11-18",
        createdAt: SEED_AT,
        updatedAt: SEED_AT,
      },
      {
        title: "Building Koda Harness",
        summary: "Building Koda Harness, a hosted AI workspace.",
        details:
          "Koda Harness is a hosted agent workspace with chats, agents, artifacts, memories, and an inbox. The interface favors dark surfaces, Cal Sans headings, and coss UI primitives.",
        text: "Building Koda Harness, a hosted AI workspace.",
        kind: "project",
        tags: ["koda", "workspace", "product"],
        confidence: 1,
        source: "Workspace seed",
        pinned: false,
        useCount: 0,
        date: "2026-11-20",
        createdAt: new Date("2026-11-20T09:00:00.000Z"),
        updatedAt: new Date("2026-11-20T09:00:00.000Z"),
      },
      {
        title: "Prefers dark interfaces and coss primitives",
        summary: "Likes dark interfaces, Cal Sans, and coss UI primitives.",
        details:
          "For visual work, default to a dark warm ground, Cal Sans for display type, and coss UI primitives for controls. Keep the accent restrained and the layout data-dense but calm.",
        text: "Likes dark interfaces, Cal Sans, and coss UI primitives.",
        kind: "preference",
        tags: ["design", "ui", "coss"],
        confidence: 1,
        source: "Workspace seed",
        pinned: false,
        useCount: 0,
        date: "2026-11-22",
        createdAt: new Date("2026-11-22T09:00:00.000Z"),
        updatedAt: new Date("2026-11-22T09:00:00.000Z"),
      },
    ]);
  }

  // Bring the original demo memories up to the richer, in-depth shape while
  // leaving any memories the user created untouched.
  await Promise.all([
    db.collection("memories").updateOne(
      { text: "Prefers concise answers with a code-first explanation.", kind: { $exists: false } },
      {
        $set: {
          title: "Prefers concise, code-first answers",
          summary: "Prefers concise answers with a code-first explanation.",
          details:
            "When explaining implementation work, lead with the code or the smallest concrete change, then add only the context needed to apply it. Keep prose tight and avoid restating the prompt.",
          kind: "preference",
          tags: ["communication", "code", "style"],
          confidence: 1,
          source: "Workspace seed",
          pinned: true,
          useCount: 0,
          updatedAt: SEED_AT,
        },
      },
    ),
    db.collection("memories").updateOne(
      { text: "Building Koda Harness, a local-first AI workspace.", kind: { $exists: false } },
      {
        $set: {
          title: "Building Koda Harness",
          summary: "Building Koda Harness, a hosted AI workspace.",
          details:
            "Koda Harness is a hosted agent workspace with chats, agents, artifacts, memories, and an inbox. The interface favors dark surfaces, Cal Sans headings, and coss UI primitives.",
          text: "Building Koda Harness, a hosted AI workspace.",
          kind: "project",
          tags: ["koda", "workspace", "product"],
          confidence: 1,
          source: "Workspace seed",
          pinned: false,
          useCount: 0,
          updatedAt: SEED_AT,
        },
      },
    ),
    db.collection("memories").updateOne(
      { text: "Likes dark interfaces, Cal Sans, and coss UI primitives.", kind: { $exists: false } },
      {
        $set: {
          title: "Prefers dark interfaces and coss primitives",
          summary: "Likes dark interfaces, Cal Sans, and coss UI primitives.",
          details:
            "For visual work, default to a dark warm ground, Cal Sans for display type, and coss UI primitives for controls. Keep the accent restrained and the layout data-dense but calm.",
          kind: "preference",
          tags: ["design", "ui", "coss"],
          confidence: 1,
          source: "Workspace seed",
          pinned: false,
          useCount: 0,
          updatedAt: SEED_AT,
        },
      },
    ),
  ]);

  if ((await db.collection("notifications").countDocuments()) === 0) {
    await db.collection("notifications").insertMany([
      {
        title: "Eval run finished",
        body: "Koda-Code-1.7B passed 92% of the frontend regression suite.",
        time: "2m ago",
        tone: "success",
        read: false,
        createdAt: new Date("2026-11-23T09:58:00.000Z"),
      },
      {
        title: "Memory updated",
        body: "A new preference was saved from your latest conversation.",
        time: "18m ago",
        tone: "info",
        read: false,
        createdAt: new Date("2026-11-23T09:42:00.000Z"),
      },
      {
        title: "Usage nearing limit",
        body: "You have used 82% of this month’s Pro workspace credits.",
        time: "1h ago",
        tone: "warning",
        read: false,
        createdAt: new Date("2026-11-23T09:00:00.000Z"),
      },
      {
        title: "Artifact shared",
        body: "The API usage notes artifact is ready for review.",
        time: "Yesterday",
        tone: "info",
        read: true,
        createdAt: new Date("2026-11-22T09:00:00.000Z"),
      },
    ]);
  }

  // Agents are created by the user. Remove the original demo roster if it is
  // still in this database, but leave any agents the user has made.
  await db.collection("agents").deleteMany({
    seed: {
      $in: [
        "agent-chief-of-staff-nova",
        "agent-product-strategist-steph",
        "agent-documentation-engineer-morgan",
        "agent-frontend-engineer-taylor",
        "agent-assistant-verity",
        "agent-code-quality-engineer-quinn",
        "agent-oss-community-manager-luna",
        "agent-devops-sre-ryan",
        "agent-research-engineer-alice",
        "agent-ai-ml-engineer-pavel",
        "agent-security-engineer-robin",
        "agent-systems-engineer-jayden",
        "agent-principal-engineer-kyle",
        "agent-qa-engineer-devin",
      ],
    },
  });

}

/** Idempotent, request-safe seed for the workspace database. */
export function ensureSeed() {
  if (!globalForMongo.kodaSeedPromise) {
    globalForMongo.kodaSeedPromise = seed().catch((error) => {
      globalForMongo.kodaSeedPromise = undefined;
      throw error;
    });
  }
  return globalForMongo.kodaSeedPromise;
}
