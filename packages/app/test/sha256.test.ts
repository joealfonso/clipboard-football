// The data loader's SHA-256 over plain http. Browsers expose crypto.subtle only in secure contexts,
// so a phone on the LAN (http://192.168.x.x) gets the pure FIPS 180-4 version instead. It must give
// the same lowercase hex, byte for byte, because the hashes feed dataHash and the save check.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { FILES, FRANCHISE_FILES, loadData } from "../src/engine/data";
import { sha256, sha256Pure } from "../src/engine/sha256";

vi.setConfig({ testTimeout: 120_000 });

const REPO = join(import.meta.dirname, "../../..");
const ascii = (s: string): Uint8Array => new TextEncoder().encode(s);
const nodeHash = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");

describe("sha256Pure: NIST vectors (FIPS 180-4 examples)", () => {
  it.each([
    ["empty", "", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"],
    ["abc", "abc", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"],
    ["448-bit", "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq", "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"],
  ])("%s", (_, msg, want) => {
    expect(sha256Pure(ascii(msg))).toBe(want);
  });

  it("one million 'a'", () => {
    expect(sha256Pure(new Uint8Array(1_000_000).fill(0x61))).toBe("cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0");
  });
});

describe("sha256Pure: lengths around the padding boundary match node:crypto", () => {
  it.each([55, 56, 63, 64, 65, 119, 120, 127, 128])("%i bytes", (n) => {
    const b = new Uint8Array(n).map((_, i) => (i * 37 + 11) & 0xff);
    expect(sha256Pure(b)).toBe(nodeHash(b));
  });

  it("a subarray view hashes only its own bytes", () => {
    const whole = ascii("xxabcxx");
    expect(sha256Pure(whole.subarray(2, 5))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("sha256Pure matches node:crypto on every data file the loader fetches", () => {
  const files = [...FILES.map(([f]) => f), ...FRANCHISE_FILES.map(([, f]) => f)];
  it.each(files)("%s", (file) => {
    const b = new Uint8Array(readFileSync(join(REPO, file)));
    expect(sha256Pure(b)).toBe(nodeHash(b));
  });
});

/** fetch for the `?url` imports: the repo file the URL names. */
const repoFetch = (async (input: RequestInfo | URL) => {
  const url = String(input).split("?")[0] as string;
  const at = url.lastIndexOf("/data/");
  if (at < 0) return new Response("not found", { status: 404 });
  return new Response(new Uint8Array(readFileSync(join(REPO, url.slice(at + 1)))));
}) as typeof fetch;

/** Runs `f` with a crypto like a page served over plain http: getRandomValues, no subtle. */
async function withoutSubtle<T>(f: () => Promise<T>): Promise<T> {
  vi.stubGlobal("crypto", { getRandomValues: <A extends ArrayBufferView>(a: A): A => a });
  try {
    expect(globalThis.crypto.subtle).toBeUndefined();
    return await f();
  } finally {
    vi.unstubAllGlobals();
  }
}

describe("sha256: Web Crypto and the fallback agree", () => {
  it("uses the fallback when crypto.subtle is missing, with the same digest", async () => {
    const b = ascii("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq");
    const withSubtle = await sha256(b);
    expect(await withoutSubtle(() => sha256(b))).toBe(withSubtle);
  });

  it("works when globalThis.crypto is missing altogether", async () => {
    vi.stubGlobal("crypto", undefined);
    try {
      expect(await sha256(ascii("abc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("loadData gives the same dataHash and franchise hash without crypto.subtle", async () => {
    vi.stubGlobal("fetch", repoFetch);
    let withSubtle: Awaited<ReturnType<typeof loadData>>;
    try {
      withSubtle = await loadData(() => {});
    } finally {
      vi.unstubAllGlobals();
    }
    const without = await withoutSubtle(async () => {
      vi.stubGlobal("fetch", repoFetch);
      return loadData(() => {});
    });
    expect(withSubtle.dataHash).toMatch(/^[0-9a-f]{64}$/);
    expect(without.dataHash).toBe(withSubtle.dataHash);
    expect(withSubtle.franchise.ok && without.franchise.ok).toBe(true);
    if (withSubtle.franchise.ok && without.franchise.ok) expect(without.franchise.franchiseDataHash).toBe(withSubtle.franchise.franchiseDataHash);
    expect(without.data.dataHashes).toEqual(withSubtle.data.dataHashes);
  });
});
