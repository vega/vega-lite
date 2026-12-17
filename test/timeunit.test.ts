import {keys} from '../src/index.js';
import {
  BINNED_TIMEUNIT_INDEX,
  containsTimeUnit,
  fieldExpr,
  formatExpression,
  isBinnedTimeUnit,
  LOCAL_MULTI_TIMEUNIT_INDEX,
  TIMEUNIT_PARTS,
} from '../src/timeunit.js';

describe('timeUnit', () => {
  describe('containsTimeUnit', () => {
    it('should return true for time unit parts', () => {
      for (const part of TIMEUNIT_PARTS) {
        expect(containsTimeUnit(part, part)).toBe(true);
      }
    });

    it('should return true for yearquarter given quarter', () => {
      expect(containsTimeUnit('yearquarter', 'quarter')).toBe(true);
    });

    it('should return true for seconds and milliseconds given secondsmilliseconds', () => {
      expect(containsTimeUnit('secondsmilliseconds', 'seconds')).toBe(true);
    });

    it('should return true for milliseconds given secondsmilliseconds', () => {
      expect(containsTimeUnit('secondsmilliseconds', 'milliseconds')).toBe(true);
    });

    it('should return false for quarter given year', () => {
      expect(containsTimeUnit('year', 'quarter')).toBeFalsy();
    });

    it('should return false for seconds given milliseconds', () => {
      expect(containsTimeUnit('milliseconds', 'seconds')).toBeFalsy();
    });

    it('should return false for day given dayofyear', () => {
      expect(containsTimeUnit('dayofyear', 'day')).toBeFalsy();
    });

    it('should return false for year given dayofyear', () => {
      expect(containsTimeUnit('dayofyear', 'year')).toBeFalsy();
    });
  });

  describe('fieldExpr', () => {
    it('should return correct field expression for yearmonthdatehoursminutesseconds', () => {
      expect(fieldExpr('yearmonthdatehoursminutesseconds', 'x')).toBe(
        'datetime(year(datum["x"]), month(datum["x"]), date(datum["x"]), hours(datum["x"]), minutes(datum["x"]), seconds(datum["x"]), 0)',
      );
    });

    it('should return correct field expression for quarter', () => {
      expect(fieldExpr('quarter', 'x')).toBe('datetime(2012, (quarter(datum["x"])-1)*3, 1, 0, 0, 0, 0)');
    });

    it('should return correct field expression for day', () => {
      expect(fieldExpr('day', 'x')).toBe('datetime(2012, 0, day(datum["x"])+1, 0, 0, 0, 0)');
    });

    it('should return correct field expression for milliseconds', () => {
      expect(fieldExpr('milliseconds', 'x')).toBe('datetime(2012, 0, 1, 0, 0, 0, milliseconds(datum["x"]))');
    });

    it('should return correct field expression for monthdate', () => {
      expect(fieldExpr('monthdate', 'x')).toBe('datetime(2012, month(datum["x"]), date(datum["x"]), 0, 0, 0, 0)');
    });

    it('should return correct field expression with utc for milliseconds', () => {
      expect(fieldExpr('utcquarter', 'x')).toBe('utc(2012, (utcquarter(datum["x"])-1)*3, 1, 0, 0, 0, 0)');

      expect(fieldExpr('utcmilliseconds', 'x')).toBe('utc(2012, 0, 1, 0, 0, 0, utcmilliseconds(datum["x"]))');
    });

    it('should return correct field expression for week', () => {
      expect(fieldExpr('week', 'x')).toBe(
        'datetime(2012, 0, min((week(datum["x"]))===0 ? 1+max((0)-0, 0) : 1+7*((week(datum["x"]))-1)+(0), 367), 0, 0, 0, 0)',
      );
    });

    it('should return correct field expression for yearweek', () => {
      // Week 53 of 2012 ends on Dec 31 and week 0 of 2013 starts on Jan 1, so
      // the expression anchors on the first Sunday of the datum's year rather
      // than overflowing into the next January.
      expect(fieldExpr('utcyearweek', 'x')).toBe(
        'utc(utcyear(datum["x"]), 0, min((utcweek(datum["x"]))===0 ? 1+max((0)-utcday(utc(utcyear(datum["x"]), 0, 1)), 0) : (1+(7-utcday(utc(utcyear(datum["x"]), 0, 1)))%7)+7*((utcweek(datum["x"]))-1)+(0), utcdayofyear(utc((utcyear(datum["x"]))+1, 0, 0))+1), 0, 0, 0, 0)',
      );
    });

    it('should return correct field expression for dayofyear', () => {
      expect(fieldExpr('dayofyear', 'x')).toBe('datetime(2012, 0, (dayofyear(datum["x"])), 0, 0, 0, 0)');
    });

    it('should return correct field expression for utcweek and utcdayofyear', () => {
      expect(fieldExpr('utcweek', 'x')).toBe(
        'utc(2012, 0, min((utcweek(datum["x"]))===0 ? 1+max((0)-0, 0) : 1+7*((utcweek(datum["x"]))-1)+(0), 367), 0, 0, 0, 0)',
      );
      expect(fieldExpr('utcdayofyear', 'x')).toBe('utc(2012, 0, (utcdayofyear(datum["x"])), 0, 0, 0, 0)');
    });
  });

  describe('template', () => {
    it('should return correct template for yearmonthdatehoursminutesseconds', () => {
      expect(formatExpression('yearmonthdatehoursminutesseconds', 'datum.x', false)).toBe(
        'timeFormat(datum.x, timeUnitSpecifier(["year","month","date","hours","minutes","seconds"], {"year-month":"%b %Y ","year-month-date":"%b %d, %Y "}))',
      );
    });

    it('should return correct template for yearmonth (No comma)', () => {
      expect(formatExpression('yearmonth', 'datum.x', false)).toBe(
        'timeFormat(datum.x, timeUnitSpecifier(["year","month"], {"year-month":"%b %Y ","year-month-date":"%b %d, %Y "}))',
      );
    });

    it('should return correct template for day', () => {
      expect(formatExpression('day', 'datum.x', false)).toBe(
        'timeFormat(datum.x, timeUnitSpecifier(["day"], {"year-month":"%b %Y ","year-month-date":"%b %d, %Y "}))',
      );
    });

    it('should return correct template for day (shortened)', () => {
      expect(formatExpression('day', 'datum.x', false)).toBe(
        'timeFormat(datum.x, timeUnitSpecifier(["day"], {"year-month":"%b %Y ","year-month-date":"%b %d, %Y "}))',
      );
    });

    it('should return correct template for QUARTER', () => {
      expect(formatExpression('quarter', 'datum.x', false)).toBe(
        'timeFormat(datum.x, timeUnitSpecifier(["quarter"], {"year-month":"%b %Y ","year-month-date":"%b %d, %Y "}))',
      );
    });

    it('should return correct template for yearquarter', () => {
      expect(formatExpression('yearquarter', 'datum.x', false)).toBe(
        'timeFormat(datum.x, timeUnitSpecifier(["year","quarter"], {"year-month":"%b %Y ","year-month-date":"%b %d, %Y "}))',
      );
    });

    it('should return correct template for milliseconds', () => {
      expect(formatExpression('milliseconds', 'datum.x', false)).toBe(
        'timeFormat(datum.x, timeUnitSpecifier(["milliseconds"], {"year-month":"%b %Y ","year-month-date":"%b %d, %Y "}))',
      );
    });

    it('should return correct template for no timeUnit', () => {
      expect(formatExpression(undefined, 'datum.x', false)).toBeUndefined();
    });

    it('should return correct template for yearmonth (No comma) with utc scale', () => {
      expect(formatExpression('yearmonth', 'datum.x', true)).toBe(
        'utcFormat(datum.x, timeUnitSpecifier(["year","month"], {"year-month":"%b %Y ","year-month-date":"%b %d, %Y "}))',
      );
    });

    it('should return correct template for utcyearmonth (No comma)', () => {
      expect(formatExpression('utcyearmonth', 'datum.x', true)).toBe(
        'utcFormat(datum.x, timeUnitSpecifier(["year","month"], {"year-month":"%b %Y ","year-month-date":"%b %d, %Y "}))',
      );
    });
  });

  describe('isBinnedTimeUnit', () => {
    it.each(keys(BINNED_TIMEUNIT_INDEX))('return true for binned time unit strings', (unit) => {
      expect(isBinnedTimeUnit(unit)).toBe(true);
    });

    it.each(keys(LOCAL_MULTI_TIMEUNIT_INDEX))('return true for binned time unit params', (unit) => {
      expect(isBinnedTimeUnit({unit, binned: true})).toBe(true);
    });
  });
});
