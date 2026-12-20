export type DemoChatSender = "customer" | "support";
export interface DemoChatMessage { id: string; sequence: number; text: string; sender: DemoChatSender; createdAt: string }
export interface DemoChatSnapshot {
  profileId: string;
  messages: DemoChatMessage[];
  unread: boolean;
  hasOlder: boolean;
  hasMoreNew: boolean;
}
export type DemoChatAction = { action: "send"; id: string; text: string } | { action: "read"; through: number };
