import { LineBuffer } from './lineBuffer';

describe('LineBuffer', () => {
  it('splits complete lines and keeps a partial tail', () => {
    const buffer = new LineBuffer(1000);
    expect(buffer.ingest('hello\nwor')).toBe(1);
    expect(buffer.getLines()).toEqual(['hello']);
    expect(buffer.getTail()).toBe('wor');
    expect(buffer.ingest('ld\n')).toBe(1);
    expect(buffer.getLines()).toEqual(['hello', 'world']);
    expect(buffer.getTail()).toBe('');
  });

  it('evicts oldest lines when maxSize is reached', () => {
    const buffer = new LineBuffer(2);
    buffer.ingest('a\nb\nc\n');
    expect(buffer.getLines()).toEqual(['b', 'c']);
  });

  it('bounds retained partial-line memory without a newline', () => {
    const buffer = new LineBuffer(1000);
    buffer.ingest('x'.repeat(5000));
    expect(buffer.getTail().length).toBeLessThanOrEqual(1024);
    expect(buffer.getHasTruncated()).toBe(true);
  });

  it('truncates a complete line longer than 1024 characters', () => {
    const buffer = new LineBuffer(1000);
    const longLine = `${'y'.repeat(2000)}\n`;
    expect(buffer.ingest(longLine)).toBe(1);
    expect(buffer.getLines()).toHaveLength(1);
    expect(buffer.getLines()[0].length).toBeLessThanOrEqual(1024);
    expect(buffer.getLines()[0].endsWith('...')).toBe(true);
    expect(buffer.getHasTruncated()).toBe(true);
    expect(buffer.getTail()).toBe('');
  });

  it('keeps empty lines and clears state', () => {
    const buffer = new LineBuffer(1000);
    expect(buffer.ingest('\n\nline\n')).toBe(3);
    expect(buffer.getLines()).toEqual(['', '', 'line']);
    buffer.clear();
    expect(buffer.getLines()).toEqual([]);
    expect(buffer.getTail()).toBe('');
    expect(buffer.getHasTruncated()).toBe(false);
    expect(buffer.length()).toBe(0);
  });
});
