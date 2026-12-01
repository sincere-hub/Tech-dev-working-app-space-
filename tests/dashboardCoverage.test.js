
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

test("five worked days across ten weekdays equals 50%",()=>{

  const result = dashboardWorkdayCycle({

    ...options,
    sessions

  });

  assert.equal(result.worked,5);
  assert.equal(result.notWorked,5);
  assert.equal(result.total,10);

});

test("assigned weekend shifts and upcoming shifts are recorded",()=>{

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

  assert.equal(result.worked,5);
  assert.equal(result.notWorked,6);
  assert.equal(result.total,11);

  assert.deepEqual(result.shiftStats,{

    assigned:3,
    attended:1,
    missed:1,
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

