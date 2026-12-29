'use strict';

const {
  formatLagosDate,
  isValidDateString,
  diffCalendarDays,
  validateServiceDates,
  calculateCountdown,
} = require('../server/utils/countdown');

const DEFAULTS = {
  serviceStartDate: '2026-11-04',
  resumptionDate: '2027-01-04',
  endDate: '2027-09-01',
};

describe('Countdown utility (Africa/Lagos calendar dates)', () => {
  test('formatLagosDate respects Africa/Lagos (UTC+1) midnight boundary', () => {
    // 23:30 UTC on Dec 28 is 00:30 WAT on Dec 29 in Africa/Lagos
    expect(formatLagosDate(new Date('2026-12-28T23:30:00.000Z'))).toBe('2026-12-29');
    // 22:59 UTC on Dec 28 is 23:59 WAT on Dec 28 in Africa/Lagos
    expect(formatLagosDate(new Date('2026-12-28T22:59:00.000Z'))).toBe('2026-12-28');
  });

  test('isValidDateString rejects malformed and impossible calendar dates', () => {
    expect(isValidDateString('2026-11-04')).toBe(true);
    expect(isValidDateString('2028-02-29')).toBe(true); // leap year
    expect(isValidDateString('2027-02-29')).toBe(false); // non-leap year
    expect(isValidDateString('2027-02-30')).toBe(false);
    expect(isValidDateString('2027-13-01')).toBe(false);
    expect(isValidDateString('04-11-2026')).toBe(false);
    expect(isValidDateString('')).toBe(false);
  });

  test('validateServiceDates enforces Start < Resumption <= End', () => {
    expect(validateServiceDates(DEFAULTS).valid).toBe(true);

    // Resumption === End is allowed
    expect(
      validateServiceDates({
        serviceStartDate: '2026-11-04',
        resumptionDate: '2027-09-01',
        endDate: '2027-09-01',
      }).valid
    ).toBe(true);

    // Start === Resumption is rejected
    const sameStart = validateServiceDates({
      serviceStartDate: '2026-11-04',
      resumptionDate: '2026-11-04',
      endDate: '2027-09-01',
    });
    expect(sameStart.valid).toBe(false);
    expect(sameStart.fieldErrors.resumptionDate).toBeDefined();

    // Resumption > End is rejected
    const afterEnd = validateServiceDates({
      serviceStartDate: '2026-11-04',
      resumptionDate: '2027-09-02',
      endDate: '2027-09-01',
    });
    expect(afterEnd.valid).toBe(false);
    expect(afterEnd.fieldErrors.endDate).toBeDefined();

    // Start > Resumption is rejected
    const beforeStart = validateServiceDates({
      serviceStartDate: '2027-01-10',
      resumptionDate: '2027-01-04',
      endDate: '2027-09-01',
    });
    expect(beforeStart.valid).toBe(false);
    expect(beforeStart.fieldErrors.resumptionDate).toBeDefined();
  });

  test('Before start clamps to 0% and reports "Service begins in N days"', () => {
    const result = calculateCountdown({
      ...DEFAULTS,
      now: new Date('2026-10-30T10:00:00+01:00'),
    });
    const total = diffCalendarDays(DEFAULTS.serviceStartDate, DEFAULTS.endDate);

    expect(result.status).toBe('before');
    expect(result.statusMessage).toBe('Service begins in 5 days');
    expect(result.daysCompleted).toBe(0);
    expect(result.weeksCompleted).toBe(0);
    expect(result.daysLeft).toBe(total);
    expect(result.weeksLeft).toBe(Math.round((total / 7) * 10) / 10);
    expect(result.percentComplete).toBe(0);

    // Singular "1 day" check
    const oneDayBefore = calculateCountdown({
      ...DEFAULTS,
      now: new Date('2026-11-03T12:00:00+01:00'),
    });
    expect(oneDayBefore.statusMessage).toBe('Service begins in 1 day');
  });

  test('On start date reports 0 days completed and 0% progress', () => {
    const result = calculateCountdown({
      ...DEFAULTS,
      now: new Date('2026-11-04T09:00:00+01:00'),
    });
    expect(result.status).toBe('active');
    expect(result.daysCompleted).toBe(0);
    expect(result.weeksCompleted).toBe(0);
    expect(result.daysLeft).toBe(301);
    expect(result.weeksLeft).toBe(43); // ceil(301 / 7) = 43
    expect(result.percentComplete).toBe(0);
    expect(result.statusMessage).toBe('PPA resumption in 61 days');
  });

  test('Mid-service calculates exact days, ceil(weeksLeft), and Lagos rollover', () => {
    // 2026-12-28T23:30:00Z is already 2026-12-29 in Lagos
    const result = calculateCountdown({
      ...DEFAULTS,
      now: new Date('2026-12-28T23:30:00.000Z'),
    });
    expect(result.today).toBe('2026-12-29');
    expect(result.daysCompleted).toBe(55); // Nov 4 -> Dec 29
    expect(result.weeksCompleted).toBe(7); // floor(55 / 7)
    expect(result.daysLeft).toBe(246); // 301 - 55
    expect(result.weeksLeft).toBe(35.1); // round(246 / 7 * 10) / 10 = 35.1
    expect(result.percentComplete).toBe(18.3); // round(55/301 * 1000)/10
    expect(result.status).toBe('active');
  });

  test('On resumption day and active PPA service messages', () => {
    const resumptionDay = calculateCountdown({
      ...DEFAULTS,
      now: new Date('2027-01-04T08:00:00+01:00'),
    });
    expect(resumptionDay.statusMessage).toBe('PPA resumption day');

    const activePpa = calculateCountdown({
      ...DEFAULTS,
      now: new Date('2027-02-01T08:00:00+01:00'),
    });
    expect(activePpa.statusMessage).toBe('Active PPA service');
  });

  test('On end date and after end date clamp to 100% and "Service complete"', () => {
    const onEnd = calculateCountdown({
      ...DEFAULTS,
      now: new Date('2027-09-01T00:00:00+01:00'),
    });
    expect(onEnd.status).toBe('complete');
    expect(onEnd.statusMessage).toBe('Service complete');
    expect(onEnd.daysLeft).toBe(0);
    expect(onEnd.weeksLeft).toBe(0);
    expect(onEnd.daysCompleted).toBe(301);
    expect(onEnd.weeksCompleted).toBe(43);
    expect(onEnd.percentComplete).toBe(100);

    const afterEnd = calculateCountdown({
      ...DEFAULTS,
      now: new Date('2027-12-01T12:00:00+01:00'),
    });
    expect(afterEnd.status).toBe('complete');
    expect(afterEnd.statusMessage).toBe('Service complete');
    expect(afterEnd.daysLeft).toBe(0);
    expect(afterEnd.weeksLeft).toBe(0);
    expect(afterEnd.daysCompleted).toBe(301);
    expect(afterEnd.percentComplete).toBe(100);
  });
});
