// Back-end for the enrollment form (Vercel serverless function).
// Receives the form, validates it, and emails the school through Resend.
// Required environment variables (set in Vercel > Settings > Environment Variables):
//   RESEND_API_KEY   your Resend API key
//   SCHOOL_EMAIL     where enrollment emails are sent (e.g. ccs.zacharylaurence@gmail.com)

const GRADES = ["Nursery", "Kindergarten", "Grade 1", "Grade 2", "Grade 3", "Grade 4", "Grade 5", "Grade 6"];

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const clean = (v, max) => String(v ?? "").trim().slice(0, max);

// Simple per-instance rate limit: 5 submissions per 10 minutes per IP.
const hits = new Map();
function limited(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 600000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 5;
}

module.exports = async function handler(req, res) {
  const wantsJson = (req.headers["content-type"] || "").includes("application/json");
  const reply = (status, message) =>
    wantsJson ? res.status(status).json({ ok: status < 300, message }) : res.redirect(303, status < 300 ? "/?sent=1#enroll" : "/?error=1#enroll");

  if (req.method !== "POST") return res.status(405).json({ ok: false, message: "Method not allowed" });

  const b = req.body || {};

  // Honeypot: bots fill this hidden field, people do not.
  if (b.website) return reply(200, "Thank you!");

  const ip = (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (limited(ip)) return reply(429, "Too many submissions. Please try again later.");

  const d = {
    learner: clean(b.learner, 120),
    grade: clean(b.grade, 30),
    parent: clean(b.parent, 120),
    mobile: clean(b.mobile, 30),
    email: clean(b.email, 160),
    barangay: clean(b.barangay, 120),
    message: clean(b.message, 2000),
  };

  if (!d.learner || !d.parent || !d.mobile) return reply(400, "Please fill in all required fields.");
  if (!GRADES.includes(d.grade)) return reply(400, "Please choose a grade level.");
  if (!/^[0-9+()\-\s]{7,30}$/.test(d.mobile)) return reply(400, "Please enter a valid mobile number.");
  if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) return reply(400, "Please enter a valid email address.");
  if (!b.consent) return reply(400, "Consent is required.");

  const key = process.env.RESEND_API_KEY;
  const to = process.env.SCHOOL_EMAIL;
  if (!key || !to) return reply(500, "The server is not configured yet.");

  const rows = [
    ["Learner", d.learner],
    ["Grade level", d.grade],
    ["Parent / guardian", d.parent],
    ["Mobile", d.mobile],
    ["Email", d.email || "(not given)"],
    ["Barangay", d.barangay || "(not given)"],
    ["Message", d.message || "(none)"],
    ["Received", new Date().toLocaleString("en-PH", { timeZone: "Asia/Manila" })],
  ];
  const html =
    `<h2>New enrollment inquiry</h2><table cellpadding="8" style="border-collapse:collapse">` +
    rows.map(([k, v]) => `<tr><td style="border:1px solid #ddd"><b>${k}</b></td><td style="border:1px solid #ddd">${esc(v)}</td></tr>`).join("") +
    `</table>`;

  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: "Solomon Institute Website <onboarding@resend.dev>",
        to: [to],
        reply_to: d.email || undefined,
        subject: `New enrollment: ${d.learner} (${d.grade})`,
        html,
      }),
    });
    if (!r.ok) {
      console.error("Resend error", r.status, await r.text());
      return reply(502, "We could not send your enrollment. Please call the school.");
    }
    return reply(200, "Thank you! The school will contact you soon.");
  } catch (e) {
    console.error(e);
    return reply(502, "We could not send your enrollment. Please call the school.");
  }
};
