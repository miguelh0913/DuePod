import "server-only";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres, { type Sql } from "postgres";
import * as schema from "./schema";

export type Database = PostgresJsDatabase<typeof schema>;

const globalForDb = globalThis as typeof globalThis & {
	__duepodSql?: Sql;
	__duepodDb?: Database;
};

let prodDb: Database | undefined;

export function getDb(): Database {
	const isProd = process.env.NODE_ENV === "production";
	const cached = isProd ? prodDb : globalForDb.__duepodDb;
	if (cached) {
		return cached;
	}

	const databaseUrl = process.env.DATABASE_URL;
	if (!databaseUrl) {
		throw new Error("DATABASE_URL environment variable is required.");
	}

	// Disable prepared statements for compatibility with PgBouncer/Supavisor transaction pooling and direct connections.
	const client = postgres(databaseUrl, { prepare: false });
	const db = drizzle(client, { schema });

	if (isProd) {
		prodDb = db;
	} else {
		globalForDb.__duepodSql = client;
		globalForDb.__duepodDb = db;
	}

	return db;
}

export async function closeDb(): Promise<void> {
	if (globalForDb.__duepodSql) {
		await globalForDb.__duepodSql.end();
		globalForDb.__duepodSql = undefined;
		globalForDb.__duepodDb = undefined;
	}
}
