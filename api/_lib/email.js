// Transactional email through Resend when configured; otherwise a quiet no-op
// (in-app notifications still happen inside the database).
/** Look up an order and email its customer. Never throws. */
export async function emailOrder(db, orderId, subject, message) {
  try {
    const { data: o } = await db.from('orders')
      .select('order_number, customer_email, total_kobo').eq('id', orderId).maybeSingle();
    if (!o?.customer_email) return false;
    const site = (process.env.JOVAN_SITE_URL || '').replace(/\/$/, '');
    return await sendEmail({
      to: o.customer_email,
      subject: `JOVAN · ${subject}`,
      text: `${message}\n\nOrder ${o.order_number} · ${(Number(o.total_kobo) / 100).toLocaleString('en-NG')} Naira${site ? `\n${site}/order.html?id=${orderId}` : ''}`
    });
  } catch {
    return false;
  }
}

export async function sendEmail({ to, subject, text }) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.JOVAN_EMAIL_FROM;
  if (!key || !from || !to) return false;
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject, text })
    });
    if (!res.ok) console.warn('Email failed:', res.status, (await res.text()).slice(0, 200));
    return res.ok;
  } catch (err) {
    console.warn('Email failed:', err.message);
    return false;
  }
}
