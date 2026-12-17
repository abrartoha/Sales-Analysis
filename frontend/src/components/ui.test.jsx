import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmDialog, Modal, Pagination, SegmentedControl, StatCard } from "./ui";

afterEach(cleanup);

describe("Modal", () => {
  it("renders nothing while closed", () => {
    render(
      <Modal open={false} title="Edit product" onClose={() => {}}>
        <p>Body</p>
      </Modal>,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("is a labelled dialog that takes focus and gives it back", async () => {
    const user = userEvent.setup();
    function Page() {
      return (
        <>
          <button>Open</button>
          <Modal open title="Edit product" onClose={() => {}}>
            <input aria-label="Name" />
          </Modal>
        </>
      );
    }
    const trigger = document.body.appendChild(document.createElement("button"));
    trigger.focus();
    const { unmount } = render(<Page />);

    const dialog = screen.getByRole("dialog", { name: "Edit product" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(document.activeElement).toBe(screen.getByLabelText("Name"));

    await user.keyboard("typed");
    expect(screen.getByLabelText("Name").value).toBe("typed");

    unmount();
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });

  it("closes on Escape, on the close button and on a click outside", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const { container } = render(
      <Modal open title="Edit product" onClose={onClose}>
        <p>Body</p>
      </Modal>,
    );

    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(container.querySelector('[aria-hidden="true"]'));
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});

describe("ConfirmDialog", () => {
  const dialog = (props) => (
    <ConfirmDialog
      open
      title="Retire this product?"
      message="It will no longer be available to sell."
      confirmLabel="Retire"
      onConfirm={() => {}}
      onCancel={() => {}}
      {...props}
    />
  );

  it("says what will happen and reports the choice", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(dialog({ onConfirm, onCancel }));

    expect(screen.getByText("It will no longer be available to sell.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Retire" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("cannot be confirmed twice while the first attempt is in flight", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(dialog({ busy: true, onConfirm }));

    const confirm = screen.getByRole("button", { name: "Retire" });
    expect(confirm.disabled).toBe(true);
    await user.click(confirm);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

describe("Pagination", () => {
  it("is hidden when everything fits on one page", () => {
    const { container } = render(<Pagination page={1} totalPages={1} onChange={() => {}} />);
    expect(container.innerHTML).toBe("");
  });

  it("moves a page at a time and stops at either end", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(<Pagination page={1} totalPages={3} onChange={onChange} />);

    expect(screen.getByRole("button", { name: /Previous/ }).disabled).toBe(true);
    await user.click(screen.getByRole("button", { name: /Next/ }));
    expect(onChange).toHaveBeenLastCalledWith(2);

    rerender(<Pagination page={3} totalPages={3} onChange={onChange} />);
    expect(screen.getByText("Page 3 of 3")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Next/ }).disabled).toBe(true);
    await user.click(screen.getByRole("button", { name: /Previous/ }));
    expect(onChange).toHaveBeenLastCalledWith(2);
  });
});

describe("SegmentedControl", () => {
  it("marks the chosen option for assistive technology and reports a new choice", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <SegmentedControl
        label="Status"
        value="pending"
        onChange={onChange}
        options={[
          { value: "pending", label: "Pending", count: 4 },
          { value: "paid", label: "Paid" },
        ]}
      />,
    );

    expect(screen.getByRole("group", { name: "Status" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Pending/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Paid" }).getAttribute("aria-pressed")).toBe("false");
    await user.click(screen.getByRole("button", { name: "Paid" }));
    expect(onChange).toHaveBeenCalledWith("paid");
  });
});

describe("StatCard", () => {
  it("colours a change by whether it is good news, not by its sign", () => {
    const { rerender } = render(
      <StatCard label="Revenue" value="$4,210" change={6.2} comparison="vs last week" />,
    );
    expect(screen.getByText("+6.2%").className).toMatch(/green/);

    // Costs going up is bad news.
    rerender(<StatCard label="Wages" value="$1,900" change={6.2} goodWhen="down" />);
    expect(screen.getByText("+6.2%").className).toMatch(/red/);
  });

  it("shows a hint instead when there is nothing to compare with", () => {
    render(<StatCard label="Revenue" value="$4,210" change={null} hint="No sales last week" />);
    expect(screen.getByText("No sales last week")).toBeTruthy();
  });
});
