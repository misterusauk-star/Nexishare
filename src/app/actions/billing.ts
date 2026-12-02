"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { changePlan, portalUrl, setCancelAtPeriodEnd, startCheckout } from "@/lib/services/stripe";

const appUrl = () => (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
const back = (msg: string): never => redirect(`/dashboard/billing?error=${encodeURIComponent(msg.slice(0, 200))}`);
const num = (fd: FormData, k: string) => Number(String(fd.get(k) ?? ""));

export async function checkoutAction(fd: FormData): Promise<void> {
  const u = await requireUser();
  const r = await startCheckout({ id: u.id, email: u.email }, num(fd, "plan"), String(fd.get("interval") ?? ""), appUrl());
  if (!r.ok) back(r.error);
  else redirect(r.url);
}

export async function switchPlanAction(fd: FormData): Promise<void> {
  const u = await requireUser();
  const r = await changePlan(u.id, num(fd, "plan"), String(fd.get("interval") ?? ""));
  if (!r.ok) back(r.error);
  redirect("/dashboard/billing?changed=1");
}

export async function cancelPlanAction(fd: FormData): Promise<void> {
  const u = await requireUser();
  const r = await setCancelAtPeriodEnd(u.id, String(fd.get("on")) === "1");
  if (!r.ok) back(r.error);
  redirect("/dashboard/billing?changed=1");
}

export async function portalAction(): Promise<void> {
  const u = await requireUser();
  const r = await portalUrl(u.id, appUrl());
  if (!r.ok) back(r.error);
  else redirect(r.url);
}
