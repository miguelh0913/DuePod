import { describe, expect, it, vi } from "vitest";

const mockConnection = vi.fn().mockResolvedValue(undefined);

vi.mock("next/server", async () => {
	const actual =
		await vi.importActual<typeof import("next/server")>("next/server");
	return {
		...actual,
		connection: () => mockConnection(),
	};
});

import { GET } from "./route";

describe("GET /api/health", () => {
	it("awaits dynamic connection and returns 200 ok with Cache-Control: no-store", async () => {
		const response = await GET();
		const body = await response.json();

		expect(mockConnection).toHaveBeenCalledTimes(1);
		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(body).toEqual({ ok: true });
	});
});
