import { describe, expect, it } from 'vitest';
import {
  formatMeasurementAnswer, initialMeasurement, measure, parseNumber, readMeasurement,
  type MeasurementConfig,
} from '../lib/tech105-measurement';

// Synthetic geometry; no course questions or answer keys belong in this fixture.
const drawing: MeasurementConfig = {
  kind: 'measurement', asset_id: 'synthetic', viewport_id: 'main',
  points: { A: [0, 0], B: [30, 40], C: [60, 40] },
  reference: { endpoints: { R0: [0, 100], R1: [100, 100] }, actual_length: 10, unit: 'ft' },
};
const calibrated = {
  ...initialMeasurement(drawing), calibrated: true, reference_points: ['R0', 'R1'],
  reference_length: '10', points: ['A', 'B'],
};

describe('TECH105 measurement evidence', () => {
  it('accepts equivalent numeric forms and rejects invalid denominators', () => {
    expect(parseNumber('1 1/2')).toBe(1.5);
    expect(parseNumber('3/2')).toBe(1.5);
    expect(parseNumber('1.5')).toBe(1.5);
    expect(parseNumber('-1 1/2')).toBe(-1.5);
    for (const value of ['1/0', 'Infinity', '1.5 ft', '', '1e100']) expect(parseNumber(value)).toBeNull();
  });

  it('keeps length independent of screen zoom and distinguishes offsets/routes', () => {
    expect(measure(drawing, calibrated)).toBe(5);
    expect(measure(drawing, { ...calibrated, zoom: 3 })).toBe(5);
    expect(measure(drawing, { ...calibrated, mode: 'horizontal_offset' })).toBe(3);
    expect(measure(drawing, { ...calibrated, mode: 'vertical_offset' })).toBe(4);
    expect(measure(drawing, { ...calibrated, mode: 'polyline_length', points: ['A', 'B', 'C'] })).toBe(8);
  });

  it('requires calibration and a valid reference/feature', () => {
    expect(() => measure(drawing, { ...calibrated, calibrated: false })).toThrow(/calibrate/);
    expect(() => measure(drawing, { ...calibrated, reference_points: ['A', 'B'] })).toThrow(/calibrate/);
    expect(() => measure(drawing, { ...calibrated, points: ['A', 'missing'] })).toThrow(/this drawing/);
    const invalid = { ...drawing, reference: { ...drawing.reference, endpoints: { R0: [0, 0], R1: [0, 0] } } } as MeasurementConfig;
    expect(() => measure(invalid, calibrated)).toThrow(/valid calibration reference/);
  });

  it('restores valid evidence and safely resets corrupt or other-viewport drafts', () => {
    const evidence = { ...calibrated, value: '5', readings: [{ points: ['A', 'B'], mode: 'distance', zoom: 1, value: '5' }] };
    expect(readMeasurement(JSON.stringify(evidence), drawing)).toEqual(evidence);
    for (const bad of ['{}', 'broken', JSON.stringify({ ...evidence, reference_points: null }), JSON.stringify({ ...evidence, viewport_id: 'detail' })]) {
      expect(readMeasurement(bad, drawing)).toEqual(initialMeasurement(drawing));
    }
    expect(formatMeasurementAnswer(JSON.stringify(evidence))).toContain('Points: A to B | Reference: 10 ft | Recorded: 100%: 5');
    expect(formatMeasurementAnswer('B')).toBe('B');
    expect(formatMeasurementAnswer('{"value":"5","points":[],"readings":[null]}')).toBe('{"value":"5","points":[],"readings":[null]}');
  });
});
