import { addWorkingHours, workingMinutesBetween, WorkCalendar } from './calendar';

const cal: WorkCalendar = { timezone: 'Asia/Dubai', workdays: [1, 2, 3, 4, 5], dayStart: '08:00', dayEnd: '17:00', holidays: new Set() };
// Dubai is UTC+4 all year. 2027-01-04 is a Monday.
const dxb = (s: string) => new Date(`${s}+04:00`);

describe('addWorkingHours', () => {
  it('stays inside one working day', () => {
    expect(addWorkingHours(dxb('2027-01-04T09:00:00'), 4, cal)).toEqual(dxb('2027-01-04T13:00:00'));
  });
  it('rolls over to the next working day', () => {
    expect(addWorkingHours(dxb('2027-01-04T15:00:00'), 4, cal)).toEqual(dxb('2027-01-05T10:00:00'));
  });
  it('starts the clock at opening time when created before hours', () => {
    expect(addWorkingHours(dxb('2027-01-04T06:30:00'), 1, cal)).toEqual(dxb('2027-01-04T09:00:00'));
  });
  it('skips the weekend', () => {
    // Friday 16:00 + 3h → Monday 10:00
    expect(addWorkingHours(dxb('2027-01-08T16:00:00'), 3, cal)).toEqual(dxb('2027-01-11T10:00:00'));
  });
  it('skips holidays', () => {
    const h = { ...cal, holidays: new Set(['2027-01-05']) };
    expect(addWorkingHours(dxb('2027-01-04T16:00:00'), 2, h)).toEqual(dxb('2027-01-06T09:00:00'));
  });
  it('treats a full SLA day as nine working hours', () => {
    expect(addWorkingHours(dxb('2027-01-04T08:00:00'), 18, cal)).toEqual(dxb('2027-01-05T17:00:00'));
  });
});

describe('workingMinutesBetween', () => {
  it('counts only working time', () => {
    expect(workingMinutesBetween(dxb('2027-01-04T16:00:00'), dxb('2027-01-05T09:30:00'), cal)).toBe(150);
    expect(workingMinutesBetween(dxb('2027-01-08T16:00:00'), dxb('2027-01-11T08:30:00'), cal)).toBe(90);
    expect(workingMinutesBetween(dxb('2027-01-09T10:00:00'), dxb('2027-01-09T12:00:00'), cal)).toBe(0);
  });
});
