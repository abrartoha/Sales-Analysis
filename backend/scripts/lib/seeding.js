/** The seeding steps shared by `db:seed` and `db:reset`. */
import { randomInt } from "node:crypto";
import { seedDatabase } from "../../src/demo/seed.js";
import { passwordSchema } from "../../src/services/passwordService.js";
import { email as emailSchema } from "../../src/middleware/validate.js";
import { out } from "./cli.js";

// Crockford base32: no I, L, O or U, so it survives being read aloud or retyped.
const PASSWORD_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** A random password such as `7KQM-2XPA-9RTD` (60 bits). */
export function generatePassword() {
  const group = () =>
    Array.from({ length: 4 }, () => PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)]).join("");
  return `${group()}-${group()}-${group()}`;
}

function checkPassword(label, value) {
  const result = passwordSchema.safeParse(value);
  if (!result.success) throw new Error(`${label}: ${result.error.issues[0].message}`);
  return value;
}

/**
 * Read the optional account settings from the environment. Passwords are
 * taken from the environment rather than flags so they stay out of shell
 * history and process listings.
 */
export function seedOptionsFromEnv(env = process.env) {
  const suppliedStaffPassword = env.SEED_STAFF_PASSWORD?.trim();
  const staffPassword = suppliedStaffPassword
    ? checkPassword("SEED_STAFF_PASSWORD", suppliedStaffPassword)
    : generatePassword();

  let admin = null;
  if (env.SEED_ADMIN_EMAIL || env.SEED_ADMIN_PASSWORD) {
    if (!env.SEED_ADMIN_EMAIL || !env.SEED_ADMIN_PASSWORD) {
      throw new Error("Set both SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD, or neither.");
    }
    const address = emailSchema.safeParse(env.SEED_ADMIN_EMAIL);
    if (!address.success) throw new Error("SEED_ADMIN_EMAIL is not a valid email address.");
    admin = {
      name: env.SEED_ADMIN_NAME?.trim() || "Cafe Owner",
      email: address.data,
      password: checkPassword("SEED_ADMIN_PASSWORD", env.SEED_ADMIN_PASSWORD),
    };
  }
  return { staffPassword, staffPasswordGenerated: !suppliedStaffPassword, admin };
}

/** Seed and print what was created. */
export async function runSeed({ months, staffPassword, staffPasswordGenerated, admin, clientOrigin }) {
  const summary = await seedDatabase({ months, staffPassword, admin, log: (message) => out(`  ${message}`) });

  const money = new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: "AUD",
    maximumFractionDigits: 0,
  });
  out();
  out(`Demo data ready in ${summary.seconds}s`);
  out(`  History          ${summary.historyFrom} to ${summary.today}`);
  out(`  Orders           ${summary.orders.toLocaleString("en-AU")} (${money.format(summary.revenue)})`);
  out(`  Branches         ${summary.branches}`);
  out(`  Products         ${summary.products}`);
  out(`  Loyalty members  ${summary.members.toLocaleString("en-AU")}`);
  out(`  Staff            ${summary.staff}`);
  out(`  Rosters          ${summary.rosters}`);
  out(`  Supplier invoices ${summary.invoices} (${summary.overdueInvoices} overdue)`);
  out(`  Campaigns        ${summary.campaigns}`);
  out(`  Stock lines      ${summary.inventoryItems}`);
  out(`  Insights         ${summary.insights}`);
  out();
  out("Sign in");
  if (summary.adminEmail) out(`  Dashboard        ${clientOrigin}/login as ${summary.adminEmail}`);
  else
    out(`  Dashboard        ${clientOrigin}/login (the first account you create becomes the administrator)`);
  out(`  Staff portal     ${clientOrigin}/staff_login`);
  out("                   any staff email, for example mia.thompson@insightbrew.example");
  if (staffPasswordGenerated) {
    out(`                   password for every demo staff member: ${staffPassword}`);
    out(
      "                   (shown once; re-run the seed, or set a password on the Staff page, to change it)",
    );
  } else {
    out("                   password: the value of SEED_STAFF_PASSWORD");
  }
  return summary;
}
