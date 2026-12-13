import test from 'node:test';
import assert from 'node:assert/strict';
import { context, load } from './helpers.mjs';

function parser() { const c = context(); load(c, 'lib/subtitle-parser.js'); return c.CRSubFix.parser; }
const header = '[Script Info]\nScriptType: v4.00+\n[Events]\n' +
  'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n';

test('ASS zero-duration effects are skipped while positive short dialogue and overrides survive', () => {
  const p = parser();
  const text = header + [
    'Dialogue: 0,0:01:11.96,0:01:11.96,Default,,0,0,0,,{\\an8}zero-effect',
    'Dialogue: 0,0:01:12.00,0:01:12.01,Default,,0,0,0,,{\\an8}short-valid',
    'Dialogue: 0,0:01:13.00,0:01:16.00,Default,,0,0,0,,normal-dialogue',
  ].join('\n');
  const cues = p.parseSubtitles(text, 'test.ass');
  assert.equal(cues.length, 2);
  assert.equal(cues[0].text, 'short-valid');
  assert.equal(cues[0].alignment, 8);
  assert.ok(cues[0].end > cues[0].start);
  assert.equal(cues[1].text, 'normal-dialogue');
  assert.ok(text.includes('zero-effect'));
});

test('one bad ASS event cannot poison valid cues or interrupt the rest of the file', () => {
  const events = ['0,broken,0:00:04.00', '0,0:00:04.00,0:00:03.00', '0,-1:00:00,0:00:04.00',
    '0,0:00:12junk,0:00:14.00', '0,0:00:04.50,0:00:05.10'];
  const text = header + events.map((ev, i) => 'Dialogue: ' + ev + ',Default,,0,0,0,,row' + i).join('\n');
  assert.deepEqual(Array.from(parser().parseSubtitles(text, 'fixture.ass'), c => c.text), ['row4']);
});

test('SRT horizontal whitespace separates multiline cues', () => {
  const text = '1\r\n00:00:01,500 --> 00:00:03,000\r\nfirst\r\nline\r\n \t\r\n2\r\n00:00:04,000 --> 00:00:05,500\r\nsecond';
  assert.deepEqual(Array.from(parser().parseSubtitles(text, 'x.srt'), c => [c.start, c.end, c.text]),
    [[1.5, 3, 'first\nline'], [4, 5.5, 'second']]);
});

test('an ASS containing only zero-duration events remains non-displayable', () => {
  assert.equal(parser().parseSubtitles(header +
    'Dialogue: 0,0:00:01.00,0:00:01.00,Default,,0,0,0,,zero', 'test.ass').length, 0);
});

test('VTT separates whitespace-only lines, skips metadata, and decodes cue entities after stripping tags', () => {
  const text = [
    'WEBVTT', '', 'NOTE', '00:00:00.000 --> 00:00:00.500', 'Not dialogue', '',
    'cue-1', '00:00:01.000 --> 00:00:02.000 align:start', '<v A>Hello &amp; &lt;go&gt;',
    ' \t ', '00:00:03.000 --> 00:00:04.000', 'Second&nbsp;line',
  ].join('\r\n');
  const cues = parser().parseSubtitles(text, 'test.vtt');
  assert.deepEqual(Array.from(cues, c => [c.start, c.end, c.text]), [
    [1, 2, 'Hello & <go>'], [3, 4, 'Second\u00a0line'],
  ]);
});
