# Banking profile pictures

Customers can upload, preview, replace or remove a picture from EazyTool's Banking Platform → Profile picture (also available in Admin Setting → Profile). NovaBank users can do the same from the avatar menu → Profile. Pictures appear in NovaBank's existing dashboard avatar.

The upload is authenticated against the active owned banking profile on EazyTool and a verified Firebase ID token on NovaBank. Neither route accepts a target account ID. JPG, PNG and WebP files up to 2 MB are decoded on the server, cropped to a 256 × 256 JPEG, and re-encoded without metadata. Unsupported, animated, corrupt and oversized images are rejected.

Processed pictures are limited to 64 KiB and stored with the profile in Firestore; no public upload URL, new storage service or new environment variable is required. This changes the cosmetic avatar only, not KYC, identity, credentials or balances.

The existing authenticated NovaBank SSO synchronization carries `profilePhoto: { photoURL, photoUpdatedAt }` in both directions. Transactional, field-only updates retain the newest server-generated timestamp. An empty photo plus a timestamp records removal, so an old synchronization cannot restore a removed photo. The shared SSO secret remains server-only.

Deploy the NovaBank receiver first, then EazyTool. An older NovaBank receiver remains compatible with accounts without a photo. If it cannot acknowledge an uploaded picture, EazyTool keeps the local photo and reports synchronization as pending. Reopening/refreshing the banking workspace retries synchronization. Native NovaBank edits are imported into EazyTool on the next account refresh or dashboard handoff.

Checks: `node --test tests/banking-profile-photo.test.mjs tests/banking-owned-profiles.test.mjs tests/novabank-balance-sync.test.mjs tests/novabank-transfer-import.test.mjs`; `node tests/banking-profile-photo-ui.mjs` against a local production server. NovaBank's own photo tests cover ID-token authorization and newest-edit merging. Browser checks mock account and upload responses and make no live customer changes.
