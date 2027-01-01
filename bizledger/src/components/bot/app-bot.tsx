"use client";

import type { ReactNode } from "react";
import { askBotAction, decideTaskAction, finishTourAction, nameBotAction } from "@/actions/bot";
import type { Proposal } from "@/lib/bot/types";
import { BotProvider } from "./bot-provider";

/** The bot wired to the signed-in business. */
export function AppBot(props: { name: string | null; tourDone: boolean; waiting: Proposal[]; suggestions: string[]; children: ReactNode }) {
  return <BotProvider {...props} home="/dashboard" send={askBotAction} decide={decideTaskAction} rename={nameBotAction} finishTour={finishTourAction} />;
}
