import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { Button, ErrorNote, Modal, TextField } from "./ui";

export default function ChangePasswordModal({ open, onClose }) {
  const { changePassword } = useAuth();
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  function close() {
    setCurrent("");
    setNext("");
    setRepeat("");
    setError("");
    onClose();
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (next !== repeat) {
      setError("The two new passwords do not match.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await changePassword(current, next);
      toast.success("Password updated. Other devices have been signed out.");
      close();
    } catch (err) {
      setError(err.details?.[0]?.message ?? err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} title="Change password" onClose={close} size="sm">
      <form onSubmit={handleSubmit} className="space-y-4">
        <ErrorNote message={error} />
        <TextField
          label="Current password"
          type="password"
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
          required
          autoComplete="current-password"
        />
        <TextField
          label="New password"
          type="password"
          value={next}
          onChange={(event) => setNext(event.target.value)}
          required
          minLength={8}
          autoComplete="new-password"
          hint="At least 8 characters. Common passwords are not accepted."
        />
        <TextField
          label="Repeat new password"
          type="password"
          value={repeat}
          onChange={(event) => setRepeat(event.target.value)}
          required
          minLength={8}
          autoComplete="new-password"
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={close} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            Update password
          </Button>
        </div>
      </form>
    </Modal>
  );
}
