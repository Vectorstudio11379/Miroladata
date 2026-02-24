import Stripe from "stripe";
import { db } from "./db";
import { billingSchedules, billingHistory, cleaningAccounts } from "@shared/schema";
import { eq, and, lte, isNotNull } from "drizzle-orm";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: "2026-01-28.clover",
});

export function getNextBillingDate(
  scheduleType: string,
  scheduleDay?: number | null,
  scheduleDayOfWeek?: number | null,
  scheduleWeekOrdinal?: string | null,
  fromDate?: Date
): Date {
  const now = fromDate || new Date();
  const year = now.getFullYear();
  const month = now.getMonth();

  switch (scheduleType) {
    case "day_of_month": {
      const day = scheduleDay || 1;
      let next = new Date(year, month, day);
      if (next <= now) {
        next = new Date(year, month + 1, day);
      }
      const maxDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
      if (day > maxDay) {
        next.setDate(maxDay);
      }
      return next;
    }

    case "weekday_of_month": {
      const dayOfWeek = scheduleDayOfWeek ?? 1;
      const ordinal = scheduleWeekOrdinal || "last";

      let next = getNthWeekdayOfMonth(year, month, dayOfWeek, ordinal);
      if (next <= now) {
        next = getNthWeekdayOfMonth(year, month + 1, dayOfWeek, ordinal);
      }
      return next;
    }

    default:
      return new Date(year, month + 1, 1);
  }
}

function getNthWeekdayOfMonth(year: number, month: number, dayOfWeek: number, ordinal: string): Date {
  const actualMonth = ((month % 12) + 12) % 12;
  const actualYear = year + Math.floor(month / 12);

  if (ordinal === "last") {
    const lastDay = new Date(actualYear, actualMonth + 1, 0);
    let d = lastDay.getDate();
    while (new Date(actualYear, actualMonth, d).getDay() !== dayOfWeek) {
      d--;
    }
    return new Date(actualYear, actualMonth, d);
  }

  const ordinalMap: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4 };
  const n = ordinalMap[ordinal] || 1;

  let count = 0;
  for (let d = 1; d <= 31; d++) {
    const date = new Date(actualYear, actualMonth, d);
    if (date.getMonth() !== actualMonth) break;
    if (date.getDay() === dayOfWeek) {
      count++;
      if (count === n) return date;
    }
  }
  return new Date(actualYear, actualMonth + 1, 0);
}

export async function createStripeCustomer(accountId: number, name: string, email?: string | null): Promise<string> {
  const customer = await stripe.customers.create({
    name,
    email: email || undefined,
    metadata: { accountId: String(accountId) },
  });

  await db.update(cleaningAccounts)
    .set({ stripeCustomerId: customer.id })
    .where(eq(cleaningAccounts.id, accountId));

  return customer.id;
}

export async function attachPaymentMethod(customerId: string, paymentMethodId: string): Promise<Stripe.PaymentMethod> {
  const pm = await stripe.paymentMethods.attach(paymentMethodId, {
    customer: customerId,
  });

  await stripe.customers.update(customerId, {
    invoice_settings: { default_payment_method: paymentMethodId },
  });

  return pm;
}

export async function getPaymentMethods(customerId: string): Promise<Stripe.PaymentMethod[]> {
  const methods = await stripe.paymentMethods.list({
    customer: customerId,
    type: "card",
  });
  return methods.data;
}

export async function removePaymentMethod(paymentMethodId: string): Promise<void> {
  await stripe.paymentMethods.detach(paymentMethodId);
}

export async function chargeAccount(
  accountId: number,
  amount: number,
  scheduleId?: number | null,
  notes?: string | null
): Promise<{ success: boolean; historyId: number; error?: string }> {
  const account = await db.select().from(cleaningAccounts).where(eq(cleaningAccounts.id, accountId)).then(r => r[0]);
  if (!account) throw new Error("Account not found");

  if (!account.stripeCustomerId) {
    throw new Error("No Stripe customer linked to this account. Please set up payment first.");
  }

  const methods = await getPaymentMethods(account.stripeCustomerId);
  if (methods.length === 0) {
    throw new Error("No payment method on file for this account.");
  }

  const [historyEntry] = await db.insert(billingHistory).values({
    accountId,
    scheduleId: scheduleId || null,
    amount,
    status: "pending",
    notes: notes || null,
    billedAt: new Date(),
  }).returning();

  try {
    const paymentIntent = await stripe.paymentIntents.create({
      amount: Math.round(amount * 100),
      currency: "usd",
      customer: account.stripeCustomerId,
      payment_method: methods[0].id,
      off_session: true,
      confirm: true,
      metadata: {
        accountId: String(accountId),
        accountName: account.name,
        billingHistoryId: String(historyEntry.id),
      },
    });

    await db.update(billingHistory)
      .set({
        status: "succeeded",
        stripePaymentIntentId: paymentIntent.id,
        stripeChargeId: paymentIntent.latest_charge as string || null,
      })
      .where(eq(billingHistory.id, historyEntry.id));

    return { success: true, historyId: historyEntry.id };
  } catch (err: any) {
    const errorMessage = err.message || "Payment failed";
    await db.update(billingHistory)
      .set({
        status: "failed",
        failureReason: errorMessage,
      })
      .where(eq(billingHistory.id, historyEntry.id));

    return { success: false, historyId: historyEntry.id, error: errorMessage };
  }
}

export async function processScheduledBilling(): Promise<{ processed: number; succeeded: number; failed: number }> {
  const now = new Date();
  const dueSchedules = await db.select()
    .from(billingSchedules)
    .where(
      and(
        eq(billingSchedules.active, true),
        lte(billingSchedules.nextBillingDate, now),
        isNotNull(billingSchedules.nextBillingDate)
      )
    );

  let processed = 0;
  let succeeded = 0;
  let failed = 0;

  for (const schedule of dueSchedules) {
    processed++;
    try {
      const result = await chargeAccount(schedule.accountId, schedule.amount, schedule.id);

      const nextDate = getNextBillingDate(
        schedule.scheduleType,
        schedule.scheduleDay,
        schedule.scheduleDayOfWeek,
        schedule.scheduleWeekOrdinal,
        now
      );

      await db.update(billingSchedules)
        .set({
          lastBilledAt: now,
          nextBillingDate: nextDate,
          updatedAt: now,
        })
        .where(eq(billingSchedules.id, schedule.id));

      if (result.success) {
        succeeded++;
      } else {
        failed++;
      }
    } catch (err: any) {
      failed++;
      console.error(`Billing failed for schedule ${schedule.id}:`, err.message);
    }
  }

  return { processed, succeeded, failed };
}

export async function createSetupIntent(customerId: string): Promise<Stripe.SetupIntent> {
  return stripe.setupIntents.create({
    customer: customerId,
    payment_method_types: ["card"],
  });
}

export { stripe };
