// Support form: saves the ticket for the admin inbox and emails a copy.
import { wrap, readJson, ok, fail, methodNotAllowed } from './_lib/http.js';
import { adminClient } from './_lib/supabase.js';
import { getAuthUser } from './_lib/auth.js';
import { rateLimit } from './_lib/rate.js';
import { sendEmail } from './_lib/email.js';

export const config = { api: { bodyParser: false } };

export default wrap(async (req, res) => {
  if (req.method !== 'POST') return methodNotAllowed(res, ['POST']);
  if (!(await rateLimit(req, 'support:submit', 10, 3600))) {
    return fail(res, 429, 'Too many messages. Try again later.', 'rate');
  }

  const body = await readJson(req);
  const name = String(body.name || '').trim().slice(0, 100);
  const email = String(body.email || '').trim().slice(0, 200);
  const subject = String(body.subject || '').trim().slice(0, 140);
  const message = String(body.message || '').trim().slice(0, 4000);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail(res, 400, 'Enter a valid email', 'email');
  if (!subject) return fail(res, 400, 'Add a subject', 'subject');
  if (message.length < 10) return fail(res, 400, 'Tell us a little more', 'message');

  const user = await getAuthUser(req).catch(() => null);
  const db = adminClient();
  const { data, error } = await db.from('support_tickets')
    .insert({ user_id: user?.id || null, name, email, subject, message })
    .select('id').single();
  if (error) return fail(res, 400, error.message, 'ticket');

  const supportEmail = process.env.JOVAN_SUPPORT_EMAIL || 'orjijenickstar@gmail.com';
  const emailed = await sendEmail({
    to: supportEmail,
    subject: `JOVAN support: ${subject}`,
    text: `From: ${name} <${email}>\nTicket: ${data.id}\n\n${message}`
  });

  return ok(res, { ticket_id: data.id, emailed });
});
