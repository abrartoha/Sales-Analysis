/** Shape and checks for a week's availability answer, shared by the two places staff can give one. */
export const WEEK_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** Form values for a week: a stored answer if there is one, otherwise nothing ticked. */
export function weekFormValues(stored) {
  return Object.fromEntries(
    WEEK_DAYS.map((day) => {
      const answer = stored?.[day];
      return [
        day,
        {
          available: Boolean(answer?.available),
          preferredStart: answer?.preferredStart ?? "",
          preferredEnd: answer?.preferredEnd ?? "",
          notes: answer?.notes ?? "",
        },
      ];
    }),
  );
}

/** The first thing wrong with a week's answer, or null. */
export function weekProblem(values) {
  for (const day of WEEK_DAYS) {
    const { available, preferredStart, preferredEnd } = values[day];
    if (!available) continue;
    if (Boolean(preferredStart) !== Boolean(preferredEnd)) {
      return `${day}: give both a preferred start and finish, or leave both empty.`;
    }
    if (preferredStart && preferredStart >= preferredEnd) {
      return `${day}: the preferred finish must be after the start.`;
    }
  }
  return null;
}

export const availableDays = (values) => WEEK_DAYS.filter((day) => values[day].available).length;
