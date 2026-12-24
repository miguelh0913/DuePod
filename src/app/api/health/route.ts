import { connection } from "next/server";
import { jsonNoStore } from "@/lib/http/responses";

export async function GET() {
	await connection();
	return jsonNoStore({ ok: true }, { status: 200 });
}
