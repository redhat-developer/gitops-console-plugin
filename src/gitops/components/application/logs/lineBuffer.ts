const TRUNCATE_LENGTH = 1024;

const truncate = (value: string, length: number): string => {
  if (value.length <= length) {
    return value;
  }
  return `${value.slice(0, Math.max(0, length - 3))}...`;
};

/** Line-oriented log buffer matching Console ResourceLog behavior. */
export class LineBuffer {
  private buffer: string[] = [];
  private tail = '';
  private hasTruncated = false;
  private readonly maxSize?: number | null;

  constructor(maxSize?: number | null) {
    this.maxSize = maxSize;
  }

  ingest(text: string): number {
    const combined = `${this.tail}${text}`;
    this.tail = '';

    const endsWithNewline = combined.endsWith('\n');
    const parts = combined.split('\n');
    const incomplete = endsWithNewline ? '' : parts.pop() ?? '';
    if (endsWithNewline) {
      parts.pop();
    }

    let lineCount = 0;
    for (const part of parts) {
      lineCount += this.pushLine(part);
    }
    this.setPartialTail(incomplete);
    return lineCount;
  }

  clear(): void {
    this.buffer = [];
    this.hasTruncated = false;
    this.tail = '';
  }

  getLines(): string[] {
    return this.buffer;
  }

  getHasTruncated(): boolean {
    return this.hasTruncated;
  }

  getTail(): string {
    return truncate(this.tail, TRUNCATE_LENGTH);
  }

  length(): number {
    return this.buffer.length;
  }

  private pushLine(part: string): number {
    if (part.length > TRUNCATE_LENGTH) {
      this.hasTruncated = true;
    }
    if (this.maxSize != null && this.buffer.length === this.maxSize) {
      this.buffer.shift();
    }
    this.buffer.push(truncate(part, TRUNCATE_LENGTH).trimEnd());
    return 1;
  }

  private setPartialTail(part: string): void {
    if (part.length > TRUNCATE_LENGTH) {
      this.hasTruncated = true;
      this.tail = part.slice(0, TRUNCATE_LENGTH);
      return;
    }
    this.tail = part;
  }
}
