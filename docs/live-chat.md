# EazyTool support chat

The global **Need help?** button offers on-site live chat and Telegram. On-site chat requires sign-in, but no paid subscription. Telegram also works for signed-out visitors. Set `TELEGRAM_SUPPORT_URL` to an HTTPS `t.me` or `telegram.me` destination; it defaults to `https://t.me/eazytool`.

The on-site conversation uses the existing Firebase Admin environment variables. No additional API key or third-party widget is required. Deploy the application normally; `supportChatConversations` and its message subcollections are created on first send. Browser access to this collection is denied by Firestore rules (including the default deny rule); all reads and writes go through `/api/support-chat` with verified ownership/admin access. No composite index is required.

Admins reply at `/admin/live-chat`, linked from the admin overview. Keep the inbox open to see incoming messages. The inbox refreshes every ten seconds; open conversations refresh every five seconds while the page is visible. The widget does not claim an agent is online or promise an immediate reply. Messages persist across sign-ins. The most recent 100 messages per conversation and 100 conversations in the inbox are displayed. There are no background email or Telegram notifications.

Verify with two test customer accounts and an admin: send messages from each customer, confirm each can see only their own messages, reply from the inbox, and check the reply appears without refreshing. Check signed-out visitors can open Telegram or sign in for private chat. Never send customer test messages to a real recipient or paste passwords/payment data into chat.
