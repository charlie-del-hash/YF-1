/**
 * Opens the few files we need inside an .xlsx, which is a zip. The browser
 * does the unpacking (DecompressionStream). What a file says about its own
 * size isn't trusted: unpacking stops at a limit, so a "zip bomb" can't fill
 * the phone's memory.
 */
import { StatementError } from "./types";

const MAX_ENTRIES = 2_000;
export const MAX_UNPACKED_BYTES = 40_000_000;

type Entry = { method: number; encrypted: boolean; packed: number; offset: number };
const broken = () => new StatementError("unknown");

export class Zip {
  private left = MAX_UNPACKED_BYTES;
  private constructor(
    private readonly bytes: Uint8Array,
    private readonly view: DataView,
    private readonly entries: Map<string, Entry>,
  ) {}

  static open(bytes: Uint8Array): Zip {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    // The list of files is at the end, after a comment of up to 65 535 bytes.
    let end = bytes.length - 22;
    const stop = Math.max(0, end - 65_535);
    while (end >= stop && view.getUint32(end, true) !== 0x06054b50) end--;
    if (end < stop) throw broken();
    const count = view.getUint16(end + 10, true);
    let at = view.getUint32(end + 16, true);
    if (count > MAX_ENTRIES) throw new StatementError("too_big");
    const entries = new Map<string, Entry>();
    for (let i = 0; i < count; i++) {
      if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) throw broken();
      const nameLength = view.getUint16(at + 28, true);
      const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
      entries.set(name.replace(/^\//, "").toLowerCase(), {
        encrypted: (view.getUint16(at + 8, true) & 1) === 1,
        method: view.getUint16(at + 10, true),
        packed: view.getUint32(at + 20, true),
        offset: view.getUint32(at + 42, true),
      });
      at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    }
    return new Zip(bytes, view, entries);
  }

  async text(name: string): Promise<string | null> {
    const e = this.entries.get(name.toLowerCase());
    if (!e) return null;
    if (e.encrypted) throw new StatementError("old_excel");
    if (e.offset + 30 > this.bytes.length || this.view.getUint32(e.offset, true) !== 0x04034b50) throw broken();
    const start = e.offset + 30 + this.view.getUint16(e.offset + 26, true) + this.view.getUint16(e.offset + 28, true);
    if (start + e.packed > this.bytes.length) throw broken();
    const packed = this.bytes.slice(start, start + e.packed);
    if (e.method === 0) return new TextDecoder().decode(this.spend(packed));
    if (e.method !== 8) throw broken();
    if (typeof DecompressionStream === "undefined") throw new StatementError("old_browser");

    const decoder = new TextDecoder();
    let out = "";
    try {
      const reader = new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return out + decoder.decode();
        out += decoder.decode(this.spend(value), { stream: true });
      }
    } catch (error) {
      throw error instanceof StatementError ? error : broken();
    }
  }

  private spend(chunk: Uint8Array): Uint8Array {
    this.left -= chunk.length;
    if (this.left < 0) throw new StatementError("too_big");
    return chunk;
  }
}
