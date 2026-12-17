import { useState } from "react";
import { CheckCircle2, Send } from "lucide-react";
import { apiPost } from "../api/client";
import { useApiData } from "../hooks/useApiData";
import { Button, ErrorNote, Modal, TextAreaField, TextField } from "./ui";

/**
 * Email a promotion to selected loyalty members.
 *
 * Only customer ids are sent; the server looks up the addresses itself and
 * leaves out anyone who has opted out of marketing.
 *
 * @param {{ recipients: Array<{ id: string, name: string, email?: string, marketingOptIn?: boolean }>, onClose: () => void }} props
 */
export default function ComposeMessageModal({ recipients, onClose }) {
  const { data: email } = useApiData("/api/email/status", null);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [senderName, setSenderName] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const reachable = recipients.filter((recipient) => recipient.email && recipient.marketingOptIn !== false);
  const leftOut = recipients.length - reachable.length;
  const tooMany = email && reachable.length > email.maxRecipients;

  async function handleSend(event) {
    event.preventDefault();
    setSending(true);
    setError("");
    try {
      setResult(
        await apiPost("/api/email/send", {
          customerIds: reachable.map((recipient) => recipient.id),
          subject: subject.trim(),
          message: message.trim(),
          senderName: senderName.trim() || undefined,
        }),
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <Modal open title="Email a promotion" onClose={onClose}>
      {result ? (
        <div className="space-y-4">
          <p className="flex items-start gap-2 text-sm text-green-700 dark:text-green-400">
            <CheckCircle2 size={18} className="shrink-0 mt-0.5" />
            {result.message}
          </p>
          <div className="flex justify-end">
            <Button onClick={onClose}>Done</Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSend} className="space-y-4">
          {email && !email.configured && (
            <ErrorNote message="Email is not set up yet. Add EMAIL_USER and EMAIL_PASS to backend/.env and restart the server, then try again." />
          )}
          <ErrorNote message={error} />

          <div>
            <p className="text-xs font-medium text-gray-600 dark:text-slate-400 uppercase mb-2">
              To {reachable.length} member{reachable.length === 1 ? "" : "s"}
              {leftOut > 0 && (
                <span className="normal-case font-normal">
                  {" "}
                  · {leftOut} left out (no email address, or opted out of marketing)
                </span>
              )}
            </p>
            <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
              {reachable.slice(0, 40).map((recipient) => (
                <span
                  key={recipient.id}
                  className="px-2.5 py-1 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded-full text-xs font-medium"
                >
                  {recipient.name}
                </span>
              ))}
              {reachable.length > 40 && (
                <span className="px-2.5 py-1 text-xs text-gray-600 dark:text-slate-400">
                  and {reachable.length - 40} more
                </span>
              )}
            </div>
            {tooMany && (
              <p className="text-xs text-red-600 dark:text-red-400 mt-2">
                At most {email.maxRecipients} members can be emailed at once. Narrow the selection.
              </p>
            )}
          </div>

          <TextField
            label="From (sender name)"
            value={senderName}
            onChange={(event) => setSenderName(event.target.value)}
            maxLength={100}
            placeholder="Defaults to your business name"
          />
          <TextField
            label="Subject"
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            required
            maxLength={150}
          />
          <TextAreaField
            label="Message"
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            required
            rows={6}
            maxLength={5000}
            hint="Each email is addressed to the member by name."
          />

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="secondary" onClick={onClose} disabled={sending}>
              Cancel
            </Button>
            <Button
              type="submit"
              icon={Send}
              loading={sending}
              disabled={!reachable.length || tooMany || (email && !email.configured)}
            >
              Send email
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
