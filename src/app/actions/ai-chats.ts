"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { parseChatTitle } from "@/lib/ai-rules.ts";
import { deleteChat, deleteUnpinned, renameChat, setPinned } from "@/lib/services/ai-chats";

const id = (n: number) => (Number.isInteger(n) && n > 0 ? n : 0);

export async function pinChatAction(chatId: number, pinned: boolean): Promise<void> {
  const u = await requireUser();
  if (id(chatId)) await setPinned(u.id, chatId, pinned);
  revalidatePath("/dashboard/assistant");
}

export async function renameChatAction(chatId: number, title: string): Promise<{ error?: string }> {
  const u = await requireUser();
  const t = parseChatTitle(String(title ?? ""));
  if (!t.ok) return { error: t.error };
  if (id(chatId)) await renameChat(u.id, chatId, t.title);
  revalidatePath("/dashboard/assistant");
  return {};
}

export async function deleteChatAction(chatId: number): Promise<void> {
  const u = await requireUser();
  if (id(chatId)) await deleteChat(u.id, chatId);
  revalidatePath("/dashboard/assistant");
}

/** Removes every chat that is not pinned. */
export async function clearChatsAction(): Promise<void> {
  const u = await requireUser();
  await deleteUnpinned(u.id);
  revalidatePath("/dashboard/assistant");
}
