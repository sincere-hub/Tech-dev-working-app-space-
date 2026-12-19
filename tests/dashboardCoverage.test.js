
import test from "node:test";

import assert from "node:assert/strict";

import {
  dashboardWorkdayCycle
} from "../src/lib/workdayCycle.js";

const t = value =>
  Date.parse(value + "+02:00");

const options = {

  now: t("2026-11-14T00:00:00"),

  from: t("2026-11-01T00:00:00"),

  to: t("2026-12-01T00:00:00"),

  createdAt: "2026-11-01T00:00:00+02:00"

};

const sessions = [2,3,4,9,10].map(day => {

  const date =
    "2026-11-" + String(day).padStart(2,"0");

  return {

    clocked_in_at:
      date + "T08:00:00+02:00",

    clocked_out_at:
      date + "T16:00:00+02:00"

  };

});

test("public holidays are excluded from calendar attendance",()=>{

  const result = dashboardWorkdayCycle({

    ...options,
    sessions

  });

  assert.equal(result.worked,4);
  assert.equal(result.notWorked,5);
  assert.equal(result.total,9);

});

test("weekend shifts are recorded separately from calendar attendance",()=>{

  const result = dashboardWorkdayCycle({

    ...options,
    sessions,

    shifts:[

      {
        starts_at:"2026-11-02T09:00:00+02:00",
        ends_at:"2026-11-02T12:00:00+02:00"
      },

      {
        starts_at:"2026-11-07T09:00:00+02:00",
        ends_at:"2026-11-07T12:00:00+02:00"
      },

      {
        starts_at:"2026-11-14T09:00:00+02:00",
        ends_at:"2026-11-14T12:00:00+02:00"
      }

    ]

  });

  assert.equal(result.worked,4);
  assert.equal(result.notWorked,5);
  assert.equal(result.total,9);

  assert.deepEqual(result.shiftStats,{

    assigned:3,
    attended:1,
    missed:1,
    excused:0,
    upcoming:1,
    inProgress:0

  });

});

test("work outside the assigned shift is not shift attendance",()=>{

  const result = dashboardWorkdayCycle({

    ...options,

    sessions:[

      {
        clocked_in_at:"2026-11-02T06:00:00+02:00",
        clocked_out_at:"2026-11-02T07:00:00+02:00"
      }

    ],

    shifts:[

      {
        starts_at:"2026-11-02T09:00:00+02:00",
        ends_at:"2026-11-02T16:00:00+02:00"
      }

    ]

  });

  assert.equal(result.worked,1);
  assert.equal(result.shiftStats.attended,0);
  assert.equal(result.shiftStats.missed,1);

});



// TD_CALENDAR_TESTS_V2

test("October contains 22 standard working days",()=>{

    const result=dashboardWorkdayCycle({

        now:Date.parse("2026-12-01T18:00:00+02:00"),

        from:Date.parse("2026-10-01T00:00:00+02:00"),

        to:Date.parse("2026-11-01T00:00:00+02:00"),

        createdAt:"2026-09-30T08:00:00+02:00",

        sessions:[],
        shifts:[]

    });

    assert.equal(result.total,22);
    assert.equal(result.worked,0);
    assert.equal(result.notWorked,22);
});

test("November excludes the configured election holiday",()=>{

    const result=dashboardWorkdayCycle({

        now:Date.parse("2026-12-01T18:00:00+02:00"),

        from:Date.parse("2026-11-01T00:00:00+02:00"),

        to:Date.parse("2026-12-01T00:00:00+02:00"),

        createdAt:"2026-10-01T00:00:00+02:00",

        sessions:[],
        shifts:[]

    });

    assert.equal(result.total,20);
    assert.equal(result.notWorked,20);
});

test("late October signup is not penalized for earlier dates or signup day", () => {
  const result = dashboardWorkdayCycle({
    now: t("2026-12-01T18:00:00"),
    from: t("2026-10-01T00:00:00"),
    to: t("2026-11-01T00:00:00"),
    createdAt: "2026-10-29T08:00:00+02:00"
  });

  assert.equal(result.total, 1);
  assert.equal(result.worked, 0);
  assert.equal(result.notWorked, 1);
});
