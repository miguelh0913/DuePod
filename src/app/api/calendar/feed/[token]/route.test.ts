import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockLookupActive = vi.fn();
const mockTouchLastAccessed = vi.fn();
const mockListDeadlinesForExport = vi.fn();

vi.mock("next/server", async () => {
	const actual =
		await vi.importActual<typeof import("next/server")>("next/server");
	return {
		...actual,
		after: (fn: () => unknown) => {
			void fn();
		},
	};
});

vi.mock("@/lib/calendar/repository", async () => {
	const actual = await vi.importActual<
		typeof import("@/lib/calendar/repository")
	>("@/lib/calendar/repository");
	return {
		...actual,
		lookupActiveCalendarFeedByHash: (...args: unknown[]) =>
			mockLookupActive(...args),
		touchCalendarFeedLastAccessed: (...args: unknown[]) =>
			mockTouchLastAccessed(...args),
	};
});

vi.mock("@/lib/deadlines/repository", () => ({
	listDeadlinesForExport: (...args: unknown[]) =>
		mockListDeadlinesForExport(...args),
}));

import { resetInMemoryRateLimits } from "@/lib/rate-limit";
import { GET } from "./route";

const VALID_TOKEN = "B".repeat(43);

describe("GET /api/calendar/feed/[token]", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		resetInMemoryRateLimits();
		mockTouchLastAccessed.mockResolvedValue(undefined);
	});

	it("returns 404 for malformed token without querying DB", async () => {
		const res = await GET(
			new NextRequest("http://localhost:3000/api/calendar/feed/bad-token.ics"),
			{ params: Promise.resolve({ token: "bad-token.ics" }) },
		);
		expect(res.status).toBe(404);
		expect(res.headers.get("Cache-Control")).toBe("no-store");
		expect(mockLookupActive).not.toHaveBeenCalled();
	});

	it("returns 404 for missing or revoked feed token", async () => {
		mockLookupActive.mockResolvedValue(null);
		const res = await GET(
			new NextRequest(
				`http://localhost:3000/api/calendar/feed/${VALID_TOKEN}.ics`,
			),
			{ params: Promise.resolve({ token: `${VALID_TOKEN}.ics` }) },
		);
		expect(res.status).toBe(404);
		expect(mockLookupActive).toHaveBeenCalledTimes(1);
	});

	it("streams private noindex text/calendar with refresh headers for active token", async () => {
		mockLookupActive.mockResolvedValue({
			id: "feed-1",
			userId: "user-1",
			statusFilter: "upcoming",
		});
		mockListDeadlinesForExport.mockResolvedValue([]);

		const res = await GET(
			new NextRequest(
				`http://localhost:3000/api/calendar/feed/${VALID_TOKEN}.ics`,
			),
			{ params: Promise.resolve({ token: `${VALID_TOKEN}.ics` }) },
		);
		const body = await res.text();
		expect(res.status).toBe(200);
		expect(res.headers.get("Content-Type")).toContain("text/calendar");
		expect(res.headers.get("Cache-Control")).toBe("private, max-age=300");
		expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
		expect(res.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
		expect(body).toContain("REFRESH-INTERVAL;VALUE=DURATION:PT1H\r\n");
		expect(mockTouchLastAccessed).toHaveBeenCalledWith("feed-1");
	});
});
