/**
 * Assistant endpoints.
 *
 *   GET  /api/chat/status   whether answers come from the language model or the local analyst
 *   POST /api/chat          { message, history? } → { reply, toolsUsed?, mode, notice? }
 *
 * Asking a question never changes data, so read-only accounts may use it.
 */
import { Router } from "express";
import { z } from "zod";
import { aiStatus } from "../ai/anthropicClient.js";
import { chat } from "../ai/chatService.js";
import { requireAuthAnyRole } from "../middleware/auth.js";
import { chatLimiter } from "../middleware/rateLimiters.js";
import { validate } from "../middleware/validate.js";

const router = Router();
router.use(requireAuthAnyRole);

const chatBody = z.object({
  message: z
    .string("message is required.")
    .trim()
    .min(1, "message is required.")
    .max(2000, "Message too long (max 2000 characters)."),
  history: z
    .array(z.object({ role: z.string().max(20), content: z.string().max(8000) }))
    .max(40)
    .optional(),
});

router.get("/status", (_req, res) => {
  res.json(aiStatus());
});

router.post("/", chatLimiter, validate({ body: chatBody }), async (req, res) => {
  res.json(await chat(req.valid.body));
});

export default router;
