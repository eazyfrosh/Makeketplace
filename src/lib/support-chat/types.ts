export interface ChatMessage {
  id: string;
  text: string;
  sender: "customer" | "support";
  createdAt: string;
}

export interface ChatConversation {
  id: string;
  email: string;
  updatedAt: string;
  lastMessage: string;
  awaitingReply: boolean;
}
