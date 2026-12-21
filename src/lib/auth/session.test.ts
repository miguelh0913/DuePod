import { afterEach, describe, expect, it, vi } from "vitest";
import { DevSessionDisabledError, getCurrentUser } from "./session";

describe("getCurrentUser", () => {
	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("fails fast in production even without DATABASE_URL", async () => {
		vi.stubEnv("NODE_ENV", "production");
		vi.stubEnv("DATABASE_URL", "");

		await expect(getCurrentUser()).rejects.toBeInstanceOf(
			DevSessionDisabledError,
		);
	});
});
