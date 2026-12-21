const LENGTH_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258,
];
const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145,
  8193, 12289, 16385, 24577,
];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CODE_LENGTH_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
const MAX_BITS = 15;

export const InflateError = {
  Invalid: "The compressed data is not valid",
  TooLarge: "The data is too large after it is decompressed",
} as const;

type Huffman = { counts: number[]; symbols: number[] };
type Tables = { literals: Huffman; distances: Huffman };

function huffman(lengths: number[]): Huffman {
  const counts = new Array<number>(MAX_BITS + 1).fill(0);
  for (const length of lengths) counts[length] = (counts[length] ?? 0) + 1;
  const offsets = new Array<number>(MAX_BITS + 2).fill(0);
  for (let bits = 1; bits <= MAX_BITS; bits++) offsets[bits + 1] = (offsets[bits] ?? 0) + (counts[bits] ?? 0);
  const symbols = new Array<number>(lengths.length).fill(0);
  lengths.forEach((length, symbol) => {
    if (length === 0) return;
    const offset = offsets[length] ?? 0;
    symbols[offset] = symbol;
    offsets[length] = offset + 1;
  });
  return { counts, symbols };
}

class Reader {
  private position = 0;
  private bitBuffer = 0;
  private bitCount = 0;

  constructor(readonly bytes: Uint8Array) {}

  bits(count: number): number {
    while (this.bitCount < count) {
      const byte = this.bytes[this.position++];
      if (byte === undefined) throw new Error(InflateError.Invalid);
      this.bitBuffer |= byte << this.bitCount;
      this.bitCount += 8;
    }
    const value = this.bitBuffer & ((1 << count) - 1);
    this.bitBuffer >>>= count;
    this.bitCount -= count;
    return value;
  }

  alignToByte() {
    this.bitBuffer = 0;
    this.bitCount = 0;
  }

  take(count: number): Uint8Array {
    const chunk = this.bytes.subarray(this.position, this.position + count);
    if (chunk.length < count) throw new Error(InflateError.Invalid);
    this.position += count;
    return chunk;
  }

  decode(table: Huffman): number {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let length = 1; length <= MAX_BITS; length++) {
      code |= this.bits(1);
      const count = table.counts[length] ?? 0;
      if (code - count < first) return table.symbols[index + (code - first)] ?? 0;
      index += count;
      first = (first + count) << 1;
      code <<= 1;
    }
    throw new Error(InflateError.Invalid);
  }
}

const FIXED_LITERALS = huffman([
  ...new Array<number>(144).fill(8),
  ...new Array<number>(112).fill(9),
  ...new Array<number>(24).fill(7),
  ...new Array<number>(8).fill(8),
]);
const FIXED_DISTANCES = huffman(new Array<number>(30).fill(5));

function repeatCount(reader: Reader, symbol: number): number {
  if (symbol === 16) return 3 + reader.bits(2);
  if (symbol === 17) return 3 + reader.bits(3);
  return 11 + reader.bits(7);
}

function readCodeLengths(reader: Reader, codeTable: Huffman, total: number): number[] {
  const lengths: number[] = [];
  while (lengths.length < total) {
    const symbol = reader.decode(codeTable);
    if (symbol < 16) {
      lengths.push(symbol);
      continue;
    }
    const previous = symbol === 16 ? lengths[lengths.length - 1] : 0;
    if (previous === undefined) throw new Error(InflateError.Invalid);
    for (let count = repeatCount(reader, symbol); count > 0; count--) lengths.push(previous);
  }
  if (lengths.length > total) throw new Error(InflateError.Invalid);
  return lengths;
}

function readDynamicTables(reader: Reader): Tables {
  const literalCount = reader.bits(5) + 257;
  const distanceCount = reader.bits(5) + 1;
  const codeLengthCount = reader.bits(4) + 4;
  const codeLengths = new Array<number>(19).fill(0);
  for (let index = 0; index < codeLengthCount; index++) codeLengths[CODE_LENGTH_ORDER[index] ?? 0] = reader.bits(3);
  const lengths = readCodeLengths(reader, huffman(codeLengths), literalCount + distanceCount);
  return { literals: huffman(lengths.slice(0, literalCount)), distances: huffman(lengths.slice(literalCount)) };
}

function copyMatch(reader: Reader, out: number[], symbol: number, distances: Huffman) {
  const lengthIndex = symbol - 257;
  const length = (LENGTH_BASE[lengthIndex] ?? 0) + reader.bits(LENGTH_EXTRA[lengthIndex] ?? 0);
  const distanceSymbol = reader.decode(distances);
  const distance = (DIST_BASE[distanceSymbol] ?? 0) + reader.bits(DIST_EXTRA[distanceSymbol] ?? 0);
  if (distance === 0 || distance > out.length) throw new Error(InflateError.Invalid);
  for (let count = 0; count < length; count++) out.push(out[out.length - distance] ?? 0);
}

function inflateBlock(reader: Reader, out: number[], tables: Tables, maxBytes: number) {
  for (;;) {
    const symbol = reader.decode(tables.literals);
    if (symbol === 256) return;
    if (symbol < 256) out.push(symbol);
    else copyMatch(reader, out, symbol, tables.distances);
    if (out.length > maxBytes) throw new Error(InflateError.TooLarge);
  }
}

export function inflateZlib(data: Uint8Array, maxBytes: number): Uint8Array {
  const reader = new Reader(data.subarray(2));
  const out: number[] = [];
  let isLast = false;
  while (!isLast) {
    isLast = reader.bits(1) === 1;
    const type = reader.bits(2);
    if (type === 0) {
      reader.alignToByte();
      const header = reader.take(4);
      const length = (header[0] ?? 0) | ((header[1] ?? 0) << 8);
      for (const byte of reader.take(length)) out.push(byte);
    } else if (type === 1) {
      inflateBlock(reader, out, { literals: FIXED_LITERALS, distances: FIXED_DISTANCES }, maxBytes);
    } else if (type === 2) {
      inflateBlock(reader, out, readDynamicTables(reader), maxBytes);
    } else {
      throw new Error(InflateError.Invalid);
    }
    if (out.length > maxBytes) throw new Error(InflateError.TooLarge);
  }
  return Uint8Array.from(out);
}
