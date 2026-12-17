import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import WeekAvailabilityFields from "./WeekAvailabilityFields";
import { availableDays, weekFormValues } from "./weekAvailability";

afterEach(cleanup);

/** The fields with the state a page would keep for them. */
function Form({ initial = null, onValues }) {
  const [values, setValues] = useState(() => weekFormValues(initial));
  onValues?.(values);
  return <WeekAvailabilityFields weekStart="2026-12-21" value={values} onChange={setValues} />;
}

describe("the week availability form", () => {
  it("lists the seven days with their dates", () => {
    render(<Form />);
    expect(screen.getAllByRole("checkbox")).toHaveLength(7);
    expect(screen.getByLabelText(/Monday.*21 Dec/)).toBeTruthy();
    expect(screen.getByLabelText(/Sunday.*27 Dec/)).toBeTruthy();
  });

  it("asks for preferred hours only on days that are ticked", async () => {
    const user = userEvent.setup();
    let latest;
    render(<Form onValues={(values) => (latest = values)} />);

    expect(screen.queryByLabelText("Preferred start")).toBeNull();
    await user.click(screen.getByLabelText(/Wednesday/));
    expect(screen.getAllByLabelText("Preferred start")).toHaveLength(1);

    await user.type(screen.getByLabelText("Note"), "Leaving at 3");
    expect(latest.Wednesday).toEqual({
      available: true,
      preferredStart: "",
      preferredEnd: "",
      notes: "Leaving at 3",
    });
    expect(availableDays(latest)).toBe(1);

    await user.click(screen.getByLabelText(/Wednesday/));
    expect(screen.queryByLabelText("Preferred start")).toBeNull();
  });

  it("shows a stored answer", () => {
    render(
      <Form initial={{ Saturday: { available: true, preferredStart: "08:00", preferredEnd: "14:00" } }} />,
    );
    expect(screen.getByLabelText(/Saturday/).checked).toBe(true);
    expect(screen.getByLabelText("Preferred start").value).toBe("08:00");
    expect(screen.getByLabelText("Preferred finish").value).toBe("14:00");
  });
});
