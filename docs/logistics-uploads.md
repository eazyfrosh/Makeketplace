# Shipment creation and package photos

Shipment creation and package image upload use the same server-side `resolveServiceAccess` policy as the protected Tracking Page. Active monthly, six-month, yearly and non-renewing paid subscriptions that include the service are accepted, along with unexpired active service/complimentary licenses and verified administrators. A separate legacy license is not required for subscribers. Unpaid, expired and revoked access remains blocked. Lookup failures return a retryable 503 instead of incorrectly reporting an inactive license.

Package pictures use the existing public Vercel Blob store. In the Vercel **Makeketplace → Storage** settings, connect a **public** Blob store to the project and its **Production** environment. Vercel supplies the server-only `BLOB_READ_WRITE_TOKEN`. Never expose it as a `NEXT_PUBLIC_*` variable. Redeploy after configuring storage. Other existing template asset uploads share this credential. The fix does not create a storage account or change billing.

The form accepts JPG, PNG and WebP originals up to 5 MiB. Pictures above 4 MiB are resized locally to at most 2048 pixels on their longest edge and encoded as JPEG before upload. The server accepts at most 4 MiB, leaving room for multipart headers under the standard Vercel function request limit. Smaller originals are retained. A 20-second Blob timeout and 25-second browser request timeout prevent indefinite waits; no automatic upload retry is made.

Missing/rejected storage credentials return `PACKAGE_IMAGE_STORAGE_UNAVAILABLE`. Runtime diagnostics distinguish absent configuration from store access rejection without printing provider errors or secrets. The form retains entered shipment details and the previous successful photo after an upload failure. Pictures remain optional; a shipment can still be created without one. Existing TrackNova public-payload behavior remains unchanged.

Validation:

- `node --test tests/logistics-create-upload.test.mjs tests/subscription-marketing-access.test.mjs tests/logistics-email.test.mjs tests/logistics-public-email.test.mjs`
- `npm run build`
- Start the production build locally on `127.0.0.1:3112`, then run `node tests/logistics-create-upload-ui.mjs`. This uses fictional subscription/shipment data, mocked Blob storage and intercepted API writes. It tests image upload, large-photo preparation, failed-upload recovery, and shipment creation on phone and desktop layouts. It never creates a production shipment or uploads a real customer picture.

After deployment, an authorized subscriber should upload a small supported picture, create a shipment and confirm its private details page shows the photo. Also check a phone photo between 4 and 5 MiB. If uploads report storage unavailable, verify the Blob connection and token scope in the deployment's environment before retrying.
