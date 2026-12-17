-- Rules the API already applies to shifts, enforced by the database as well.

-- One shift per person per day in a roster. If an older version let a
-- duplicate through, the first one entered is kept.
DELETE FROM roster_shifts later
USING roster_shifts earlier
WHERE later.roster_id = earlier.roster_id
  AND later.staff_id = earlier.staff_id
  AND later.date = earlier.date
  AND (later.created_at, later.id) > (earlier.created_at, earlier.id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_shifts_one_per_day ON roster_shifts (roster_id, staff_id, date);

-- A shift ends after it starts and has a break of zero or more minutes.
-- NOT VALID: new and changed rows are checked; rows already stored are left
-- as they are rather than guessed at.
ALTER TABLE roster_shifts
  DROP CONSTRAINT IF EXISTS roster_shifts_times_check,
  DROP CONSTRAINT IF EXISTS roster_shifts_break_check;

ALTER TABLE roster_shifts
  ADD CONSTRAINT roster_shifts_times_check CHECK (end_time > start_time) NOT VALID,
  ADD CONSTRAINT roster_shifts_break_check CHECK (break_minutes >= 0) NOT VALID;
