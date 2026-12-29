'use strict';

const { sanitizeCsvCell, escapeCsvCell, formatCsvRow } = require('../server/utils/csv');

describe('CSV escaping and formula-injection neutralisation', () => {
  test('neutralises formula-injection triggers with leading apostrophe', () => {
    expect(sanitizeCsvCell('=1+1')).toBe("'=1+1");
    expect(sanitizeCsvCell('+SUM(A1:A2)')).toBe("'+SUM(A1:A2)");
    expect(sanitizeCsvCell('-10')).toBe("'-10");
    expect(sanitizeCsvCell('@cmd|calc')).toBe("'@cmd|calc");
    expect(sanitizeCsvCell('\t=cmd')).toBe("'\t=cmd");
    expect(sanitizeCsvCell('\r=cmd')).toBe("'\r=cmd");
    expect(sanitizeCsvCell('LAB-2026-001')).toBe('LAB-2026-001');
  });

  test('handles null and undefined values safely', () => {
    expect(sanitizeCsvCell(null)).toBe('');
    expect(sanitizeCsvCell(undefined)).toBe('');
    expect(escapeCsvCell(null)).toBe('');
  });

  test('quotes cells containing commas, quotes, or newlines per RFC 4180', () => {
    expect(escapeCsvCell('simple')).toBe('simple');
    expect(escapeCsvCell('a, b')).toBe('"a, b"');
    expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCsvCell('line1\nline2')).toBe('"line1\nline2"');
    expect(escapeCsvCell('=HYPERLINK("http://x","click")')).toBe(
      `"'=HYPERLINK(""http://x"",""click"")"`
    );
  });

  test('formatCsvRow joins escaped cells with CRLF', () => {
    expect(formatCsvRow(['2026-12-28', 'A.O.', 'Upper GI', 'Drafted', 'Mild, gastritis'])).toBe(
      '2026-12-28,A.O.,Upper GI,Drafted,"Mild, gastritis"\r\n'
    );
  });
});
