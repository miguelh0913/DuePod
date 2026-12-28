import { describe, expect, it } from "vitest";
import { readJsonBounded, verifySameOrigin } from "./responses";

describe("verifySameOrigin", () => {
	it("allows requests without Origin or Sec-Fetch-Site headers", () => {
		const req = new Request("https://duepod.fyi/api/courses", {
			method: "POST",
		});
		expect(verifySameOrigin(req)).toBeNull();
	});

	it("allows matching same-origin Origin header", () => {
		const req = new Request("https://duepod.fyi/api/courses", {
			method: "POST",
			headers: {
				origin: "https://duepod.fyi",
				host: "duepod.fyi",
			},
		});
		expect(verifySameOrigin(req)).toBeNull();
	});

	it("blocks cross-site Sec-Fetch-Site header", () => {
		const req = new Request("https://duepod.fyi/api/courses", {
			method: "POST",
			headers: { "sec-fetch-site": "cross-site" },
		});
		expect(verifySameOrigin(req)?.status).toBe(403);
	});

	it("blocks mismatched Origin and Origin: null", () => {
		const crossOrigin = new Request("https://duepod.fyi/api/courses", {
			method: "POST",
			headers: {
				origin: "https://evil.duepod.fyi",
				host: "duepod.fyi",
			},
		});
		expect(verifySameOrigin(crossOrigin)?.status).toBe(403);

		const nullOrigin = new Request("https://duepod.fyi/api/courses", {
			method: "POST",
			headers: { origin: "null", host: "duepod.fyi" },
		});
		expect(verifySameOrigin(nullOrigin)?.status).toBe(403);
	});

	it("prefers host over empty x-forwarded-host and falls back to request URL when both missing", () => {
		const hostWins = new Request("https://internal.local/api/courses", {
			method: "POST",
			headers: {
				"x-forwarded-host": "",
				host: "duepod.fyi",
				origin: "https://duepod.fyi",
			},
		});
		expect(verifySameOrigin(hostWins)).toBeNull();

		const internalRejected = new Request("https://internal.local/api/courses", {
			method: "POST",
			headers: {
				"x-forwarded-host": "",
				host: "duepod.fyi",
				origin: "https://internal.local",
			},
		});
		expect(verifySameOrigin(internalRejected)?.status).toBe(403);

		const urlFallback = new Request("https://duepod.fyi/api/courses", {
			method: "POST",
			headers: {
				origin: "https://evil.example",
			},
		});
		expect(verifySameOrigin(urlFallback)?.status).toBe(403);
	});
});

describe("readJsonBounded", () => {
	it("parses valid JSON within byte cap", async () => {
		const req = new Request("https://duepod.fyi/api/test", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ hello: "world" }),
		});
		const res = await readJsonBounded(req, 1024);
		expect(res).toEqual({ ok: true, data: { hello: "world" } });
	});

	it("returns 413 when Content-Length exceeds cap", async () => {
		const req = new Request("https://duepod.fyi/api/test", {
			method: "POST",
			headers: {
				"content-type": "application/json",
				"content-length": "99999",
			},
			body: "{}",
		});
		const res = await readJsonBounded(req, 100);
		expect(res.ok).toBe(false);
		if (!res.ok) expect(res.response.status).toBe(413);
	});

	it("returns 413 when chunked stream exceeds cap without Content-Length", async () => {
		const stream = new ReadableStream({
			start(controller) {
				controller.enqueue(new TextEncoder().encode("x".repeat(64)));
				controller.enqueue(new TextEncoder().encode("y".repeat(64)));
				controller.close();
			},
		});
		const req = new Request("https://duepod.fyi/api/test", {
			method: "POST",
			body: stream,
			duplex: "half",
		} as RequestInit);
		const res = await readJsonBounded(req, 100);
		expect(res.ok).toBe(false);
		if (!res.ok) expect(res.response.status).toBe(413);
	});

	it("returns 400 for empty body, malformed JSON, and invalid UTF-8", async () => {
		const emptyReq = new Request("https://duepod.fyi/api/test", {
			method: "POST",
		});
		const emptyRes = await readJsonBounded(emptyReq, 100);
		expect(emptyRes.ok).toBe(false);
		if (!emptyRes.ok) expect(emptyRes.response.status).toBe(400);

		const badJsonReq = new Request("https://duepod.fyi/api/test", {
			method: "POST",
			body: "{nope",
		});
		const badJsonRes = await readJsonBounded(badJsonReq, 100);
		expect(badJsonRes.ok).toBe(false);
		if (!badJsonRes.ok) expect(badJsonRes.response.status).toBe(400);

		const badUtf8Req = new Request("https://duepod.fyi/api/test", {
			method: "POST",
			body: new Uint8Array([0xff, 0xfe]),
		});
		const badUtf8Res = await readJsonBounded(badUtf8Req, 100);
		expect(badUtf8Res.ok).toBe(false);
		if (!badUtf8Res.ok) expect(badUtf8Res.response.status).toBe(400);
	});
});
