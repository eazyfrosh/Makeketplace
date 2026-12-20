# Banking demo support chat

Each banking **profile** has one private conversation. Its participant uses the **Demo support** button in NovaBank; its EazyTool owner opens **Demo support inbox** beside Admin Setting on the Banking Platform dashboard. Selecting another banking profile selects a different conversation.

Both views identify the chat as demo assistance. The interface provides plain-text messaging, with no attachment upload, payment controls, credential forms, or editable support identity. It reminds participants not to send passwords, PINs, or payment details.

## Access and storage

- EazyTool derives the active profile from the verified owner login and banking session. An administrator role does not bypass profile ownership.
- NovaBank verifies its Firebase identity and resolves the associated profile on the server. The existing private `NOVABANK_SSO_SHARED_SECRET` authenticates its connection to EazyTool. Browser-supplied profile IDs and sender roles cannot select another conversation.
- Managed NovaBank identities use the existing `eazytool_bank_…` mapping. Legacy email-based identities receive a server-only binding during their next EazyTool handoff. A conflicting legacy binding disables chat for that identity instead of moving its conversation.
- Conversations and messages are stored in EazyTool's `bankingDemoConversations` collection. Client Firestore access is denied. Legacy identity bindings are stored in NovaBank's server-only `bankDemoSupportBindings` collection.
- Successful sends are acknowledged only after a Firestore transaction commits. UUID request IDs make retries idempotent. Reads advance a monotonic cursor bounded to existing messages.
- Messages are limited to 2,000 characters, 200 sends per day per participant/support side, and at least 1.5 seconds between new sends. History loads in pages of 50 messages. Polling retrieves only new messages after the initial page.
- Open conversations check for updates every four seconds. Closed-widget unread indicators check every 15 seconds. Polling pauses in hidden browser tabs.

## Rollout

1. Deploy EazyTool first, including `/api/banking/demo-support` and its authenticated visitor endpoint.
2. Deploy NovaBank, including `/api/demo-support` and its dashboard widget.
3. Retain the existing Firebase and private NovaBank connector configuration on both deployments. No new environment variables or third-party chat account are required.
4. Publish the updated Firestore rules through the existing rules deployment process. The new collections also remain inaccessible under the existing default-deny rules until then.
5. For a legacy profile, use **Open Novabank Dashboard** from EazyTool once to establish its chat binding. New managed profiles resolve directly.

After both deployments, use a disposable demo profile to send a question from NovaBank and reply from its EazyTool inbox. Reload to check history and unread indicators, then sign in to a separate profile to confirm isolation. Local checks use fictional identities and in-memory storage; they do not send real customer messages.
