import { getServiceBySlug } from "@/lib/data/services";
import { guideForPath } from "@/lib/guides/catalog";

export interface PointingStep {
  title: string;
  body: string;
  targets: string[];
  advanceOnClick?: boolean;
  followLink?: boolean;
}
export interface PointingTour { id: string; guideId: string; title: string; steps: PointingStep[] }
const anchor = (id: string) => `[data-tour="${id}"]`;
const point = (id: string, title: string, body: string, options: Partial<PointingStep> = {}): PointingStep => ({ title, body, targets: [anchor(id)], ...options });
const tour = (id: string, guideId: string, title: string, steps: PointingStep[]): PointingTour => ({ id, guideId, title, steps });

const home = tour("home", "getting-started", "Find your way around EazyTool", [
  point("nav-services", "Find a service here", "Choose Services / Tools to browse what you can do. You can click the highlighted link now and this tour will continue on that page.", { targets: [anchor("nav-services"), anchor("mobile-services")], followLink: true }),
  point("nav-pricing", "Check subscription access", "Pricing shows access periods. Already subscribed? Look for the dashboard message instead of paying again.", { targets: [anchor("nav-pricing"), anchor("home-pricing")], followLink: true }),
  point("nav-account", "Open your account", "Use your dashboard when signed in, or Log in / Get started to enter your account.", { targets: [anchor("nav-account"), anchor("mobile-account")], followLink: true }),
]);

export function getPointingTour(pathname: string): PointingTour | undefined {
  if (pathname === "/" || pathname === "/dashboard") return home;
  if (pathname === "/services") return tour("services", "getting-started", "Choose and open a service", [
    point("service-search", "Type the task you want to do", "Search for a tool or task, such as email or tracking. Type normally in the highlighted field; the results update as you type."),
    point("service-filters", "Narrow the list", "Use All or a category to show the services you want. Choose All to see every category again."),
    point("service-learn", "See what a service does", "Choose Learn more to see features and instructions. You can follow this link and continue the tour there.", { followLink: true }),
    point("service-open", "Open a tool you can use", "Open service takes active subscribers to their tool. Get access opens Pricing if you need a subscription. Coming soon services remain unavailable.", { followLink: true }),
    point("service-guide", "Return to detailed instructions", "Every service has its own step-by-step guide. Use this link whenever you need the full instructions.", { followLink: true }),
  ]);
  if (pathname === "/services/premium-templates" || pathname === "/platform/premium-templates") return tour("website-templates", "premium-templates", "Choose and personalize a website", [
    point("template-card", "Choose your website design", "Review a template’s name and description. Scroll through the other designs before deciding which one to use."),
    point("template-preview", "Preview your own website", "My Website opens your private preview after access is checked. This button does not buy a domain or publish changes."),
    point("template-editor", "Open your private editor", "Choose Editor to customize that template’s name, logo, colors and content. It opens the template’s workspace; save and preview changes there."),
    point("template-admin", "Manage your template", "Generate / Open Admin opens the selected template’s owner controls. Finish this tour when you are ready to work in that workspace."),
  ]);
  if (pathname.startsWith("/services/")) {
    const service = getServiceBySlug(pathname.split("/")[2]);
    if (!service) return undefined;
    return tour(`service-${service.slug}`, service.slug, `${service.name}: where to start`, service.comingSoon ? [
      point("service-status", "This service is coming soon", "This label means the service is not available yet. No purchase or sending action is needed."),
      point("service-guide-link", "Read the availability guide", "Open this guide for the current service status and links to available tools.", { followLink: true }),
    ] : [
      point("service-features", "Review the available features", "This area explains what you can do with the service. Check the features before opening the tool."),
      point("service-open", "Open the service", "Use Open service if your subscription includes this tool. Get access opens Pricing. Support website templates use Browse Templates.", { targets: [anchor("service-open"), anchor("support-browse")], followLink: true }),
      point("service-guide-link", "Keep the full instructions nearby", "This link opens the detailed guide for this exact service.", { followLink: true }),
    ]);
  }
  if (pathname === "/pricing") return tour("pricing", "subscription", "Understand access before paying", [
    point("billing-option-monthly", "Compare monthly access", "This option shows the monthly total. Already subscribed accounts see Go to dashboard instead of a new payment."),
    point("billing-option-six_months", "Compare six months of access", "Review this total for six months of access before choosing a period."),
    point("billing-option-yearly", "Compare yearly access", "Review the yearly total. Prices and benefits remain the normal server-configured values."),
    point("plan-benefits", "Check what is included", "Read the included tools and benefits. Domains and wallet top-ups are separate purchases."),
    point("billing-choice", "Choose only when ready", "Choose a period to start secure checkout, or Go to dashboard if already subscribed. The tour never presses this payment button for you."),
    point("pricing-services", "Open an included tool", "These links open services directly when you have access. You can follow a link now and continue the tour on the tool’s page.", { followLink: true }),
  ]);
  if (pathname === "/auth/login" || pathname === "/auth/signup") return tour(`account-${pathname.endsWith("signup") ? "signup" : "login"}`, "profile", "Enter your account details", [
    ...(pathname.endsWith("signup") ? [{ title: "Enter your name", body: "Use the name you want associated with your EazyTool account.", targets: ["#name"] }] : []),
    { title: "Enter your email address", body: "Use the email address for your EazyTool account. The tour does not read or save anything you type.", targets: ["#email"] },
    { title: "Enter your password privately", body: "Enter your account password. You can use the show/hide control if needed. Keep your password private.", targets: ["#password"] },
    { title: pathname.endsWith("signup") ? "Create your account" : "Log in when ready", body: "Check the required fields, then use this button yourself. The normal authentication checks still apply.", targets: ["main form button[type=submit]"] },
  ]);
  if (pathname.startsWith("/auth/forgot-password") || pathname.startsWith("/auth/reset-password")) return tour("account-recovery", "profile", "Recover your account", [
    { title: "Complete the recovery form", body: "Use your account email, or enter the new password requested by your recovery link. Never share recovery links or codes.", targets: ["main form input:not([type=hidden])"] },
    { title: "Submit when your details are ready", body: "Use this button to complete the current recovery step. Check your inbox and spam folder for the instructions.", targets: ["main form button[type=submit]"] },
  ]);
  if (pathname === "/wallet") return tour("wallet", "wallet", "Add and check wallet funds", [
    point("wallet-balance", "Check available wallet funds", "This is the balance available for eligible EazyTool purchases. It is separate from simulated Banking Platform balances."),
    point("wallet-fund", "Open the funding form", "Click Add funds to open the amount form. The tour moves to the amount field after you click.", { advanceOnClick: true }),
    { title: "Enter an amount in naira", body: "Choose the amount within the displayed limits. Opening this form and typing an amount does not take payment.", targets: ["#wallet-amount"] },
    point("wallet-continue", "Review before secure payment", "When you are ready, this button starts Paystack checkout. Payment must be verified before the wallet is credited. You can finish or exit the tour without paying."),
    point("wallet-history", "Check deposits and purchases", "Open transaction history to see the status and reference of an existing deposit before paying again.", { followLink: true }),
  ]);
  if (pathname.startsWith("/wallet/")) return tour("wallet-history", "wallet", "Check wallet activity", [
    { title: "Review transaction activity", body: "Open an entry to inspect its status and reference. For a missing confirmed deposit, give support the transaction reference before paying again.", targets: ["main h1"] },
  ]);
  if (pathname === "/domains") return tour("domains", "domains", "Search before buying a domain", [
    { title: "Enter the domain you want", body: "Type a domain name. Check its spelling before searching.", targets: ['input[aria-label="Domain name"]'] },
    point("domain-search", "Check availability", "Click Search yourself to check current availability and prices. Search does not register or pay for a domain."),
    { title: "Review the search results", body: "Check availability, the registration total and renewal price. Select a payment option only for the domain you want; owner details appear next.", targets: ['[aria-labelledby="domain-results-title"] article', "#domain-results-title"] },
    point("domain-owner", "Complete the legal owner details", "This section appears after you choose an available domain and payment method. Enter accurate contact details, review the terms and total, and confirm only when ready."),
  ]);
  if (pathname.startsWith("/dashboard/domains")) return tour("my-domains", "domains", "Review your registered domains", [
    { title: "Check your domain status", body: "Select a domain to inspect its registration, expiry and available setup actions. Pending orders are still being checked; do not repeat the purchase just because setup is pending.", targets: ["main h1"] },
  ]);
  if (pathname === "/platform/email-designer" || pathname === "/platform/email-flash") return tour("email-designer", "email-designer", "Write, preview and send an email", [
    point("email-presets", "Choose a starting design", "Pick the template closest to your message. You can also reopen a saved design."),
    point("email-edit-tab", "Open the editing workspace", "On a phone, choose Edit details to reveal the form. On larger screens the editor is already visible.", { targets: [anchor("email-edit-tab"), anchor("email-fields")], advanceOnClick: true }),
    point("email-fields", "Name your saved design", "Give the design a name so you can find it again. The other editor fields let you change branding, message and colors.", { targets: ['[data-tour="email-field-design-name"] input'] }),
    { title: "Set the email subject", body: "Write a clear subject line here. Review it before sending a test.", targets: ['[data-tour="email-field-subject-line"] input'] },
    point("email-preview-tab", "Open the preview", "Choose Preview on a phone, or review the visible preview on desktop.", { targets: [anchor("email-preview-tab"), anchor("email-preview")], advanceOnClick: true }),
    point("email-preview", "Review the complete message", "Check the layout and text. Preserve any demo or unverified-status labels."),
    point("email-save", "Save your design", "Use Save design to keep your work. The tour will not save or overwrite a design for you."),
    point("email-send-tab", "Open sending and history", "Choose Send & history on a phone to see delivery options.", { targets: [anchor("email-send-tab"), anchor("email-send")], advanceOnClick: true }),
    point("email-send", "Test before sending to a recipient", "Use your account’s test-email option first. The shared sender must be configured. For recipient delivery, check the address and consent before choosing Send email yourself."),
  ]);
  if (pathname.startsWith("/platform/logistics-platform/shipments/")) return tour("shipment-workspace", "logistics-platform", "Create or update a shipment", [
    { title: "Check shipment information", body: "Complete or review the carrier, sender, receiver and route details here.", targets: [anchor("shipment-form"), anchor("shipment-overview")] },
    { title: "Add package details or an update", body: "For a new shipment, add the package and optional content image. On an existing shipment, review the event status, location and description before saving.", targets: [anchor("shipment-package"), anchor("shipment-event")] },
    { title: "Save only when ready", body: "Review your information and use the normal save controls yourself. The tour never creates a shipment or event automatically.", targets: [anchor("shipment-save"), anchor("shipment-event-save")] },
  ]);
  if (pathname.startsWith("/platform/logistics-platform")) return tour("logistics", "logistics-platform", "Manage shipment tracking", [
    point("shipment-create", "Create a tracking code", "Choose Create a shipment to enter the sender, receiver, route and package details.", { followLink: true }),
    point("shipment-list", "Open a saved shipment", "Select one of your shipments to review its tracking code and add status events. This list may be empty until you create a shipment."),
    point("shipment-track", "Check the public tracking page", "Use Track a shipment to look up a code and review the latest saved update.", { followLink: true }),
  ]);
  if (pathname.startsWith("/platform/banking-platform/settings")) return tour("banking-settings", "banking-platform", "Manage a demo banking account", [
    { title: "Review the selected profile", body: "Check the profile information for this banking account before editing it.", targets: ["#settings-first-name", "main form"] },
    { title: "Create another demo account", body: "Use the new-account name field and its create button when you want another account under this profile.", targets: ['input[aria-label="New account name"]'] },
    { title: "Keep your PIN private", body: "Use the PIN fields only when setting or changing the banking PIN. The tour never reads or saves your entry.", targets: ["#settings-new-pin"] },
    { title: "Choose a balance to adjust", body: "Select Current, Savings or Fixed Account, choose Add funds or Remove funds, then enter an amount and reason. These changes affect the selected demo balance.", targets: ["#funds-account"] },
  ]);
  if (pathname.startsWith("/platform/banking-platform/transactions")) return tour("banking-transactions", "banking-platform", "Review and edit banking receipts", [
    point("banking-refresh", "Refresh transaction history", "This checks the linked profile for NovaBank activity. Refreshing is not a new transfer."),
    { title: "Open a transaction receipt", body: "Select an existing transaction row to inspect its receipt. If history is empty, there is no receipt to edit yet.", targets: ["main tbody tr"] },
    { title: "Use the receipt editor", body: "Use the edit control on a transaction when available. Review changes to amount, fee, date, time or note before saving.", targets: ["main tbody tr button"] },
  ]);
  if (pathname.startsWith("/platform/banking-platform")) return tour("banking", "banking-platform", "Use your demo banking workspace", [
    { title: "Choose or create a banking profile", body: "Use the banking sign-in/profile controls for the account you want to manage. This is separate from your EazyTool login.", targets: [anchor("banking-profiles"), "main form"] },
    point("banking-settings", "Manage the selected demo account", "Admin Setting opens banking account settings. New demo accounts should have zero balance and empty history.", { followLink: true }),
    point("banking-transactions", "Review transactions and receipts", "Open Transactions to review demo activity. Refresh transactions checks for NovaBank transfers; use the receipt editor where available.", { followLink: true }),
    point("banking-novabank", "Open NovaBank", "Open Novabank Dashboard opens the selected profile’s banking workspace. Simulated balances and receipts are not real payments."),
  ]);
  if (pathname === "/platform/ai-automation") return tour("receipts", "receipt-generator", "Design a sample receipt", [
    point("receipt-template", "Choose the receipt template", "Select the demo receipt style here. Different styles provide different fields."),
    point("receipt-fields", "Enter fictional sample details", "Edit the fields for your sample, including the available amount, date and reference options. Keep the demo or sample labels.", { targets: ['[data-tour="receipt-fields"] input:not([type=checkbox]):not([type=file])'] }),
    point("receipt-preview", "Check the result", "Review your live preview before exporting. A generated sample is not proof of a real payment."),
    point("receipt-export", "Download when ready", "Use these export controls to download the available format. The tour does not generate or download a file automatically."),
  ]);
  if (pathname === "/platform/qr-code-generator") return tour("qr", "qr-code-generator", "Create a scannable QR code", [
    point("qr-modes", "Choose what scanning should do", "Choose Website, Text, Email, Phone, SMS, Wi-Fi or Contact."),
    point("qr-fields", "Enter the content", "Type the link or information for your chosen QR type. Only include information you are comfortable sharing.", { targets: ['[data-tour="qr-fields"] input', '[data-tour="qr-fields"] textarea'] }),
    point("qr-design", "Choose readable colors and size", "Keep strong contrast between the code and background so it can be scanned."),
    point("qr-preview", "Review the code", "The preview updates as you edit. Check the destination before sharing."),
    point("qr-download", "Download and scan-test", "Choose a download format yourself, then scan the saved image with a phone to check it."),
  ]);
  if (pathname === "/platform/airline-booking-platform") return tour("flight-search", "airline-booking-platform", "Create a sample itinerary", [
    { title: "Choose your departure airport", body: "Open From, search by city or airport code, and select an airport.", targets: ['[data-tour="flight-from"] button'] },
    { title: "Choose your destination", body: "Use To to select the arrival airport.", targets: ['[data-tour="flight-to"] button'] },
    point("flight-date", "Choose your travel date", "Enter the departure date and the return date if you selected a round trip."),
    point("flight-search", "Search when the route is ready", "Set any passenger, cabin and optional flight preferences, then choose Search Flights yourself. Results are for sample itineraries, not real tickets."),
  ]);
  if (pathname.startsWith("/platform/airline-booking-platform")) return tour("flight-workspace", "airline-booking-platform", "Complete your sample itinerary", [
    { title: "Review the current itinerary step", body: "Complete the fields or select the flight option on this page. Use fictional passenger details for a demo.", targets: [anchor("flight-result"), "main form input", anchor("flight-edit"), "main h1"] },
    { title: "Continue or adjust your itinerary", body: "Use the current step’s Continue or schedule editor control. Save date, time, amount and route-label edits before exporting.", targets: ["main form button[type=submit]", anchor("flight-edit"), anchor("flight-result")] },
    { title: "Preview before downloading", body: "Where available, Download PDF exports the sample itinerary. Keep its sample labels. The tour does not book a real ticket or email anyone.", targets: [anchor("flight-download")] },
  ]);
  if (/^\/support-templates\/[^/]+\/editor/.test(pathname)) return tour("support-editor", "support-website-templates", "Customize a support website", [
    point("support-editor-tabs", "Choose what to customize", "Use these editor sections to choose branding, content and other available settings."),
    point("support-editor-field", "Replace the example details", "Edit the selected section’s fields with your own business information."),
    point("support-editor-save", "Save when ready", "Save project keeps your changes. The tour does not save or publish anything for you."),
    point("support-editor-preview", "Check your saved website", "Preview opens your website so you can review it before sharing."),
  ]);
  if (pathname.startsWith("/support-templates")) return tour("support-templates", "support-website-templates", "Create your support website", [
    point("support-template", "Choose a support design", "Review the template name, description and category before choosing one."),
    point("support-preview", "Preview the template", "Preview opens the design so you can check the layout before customizing it."),
    point("support-customize", "Open the editor", "Customize opens your own support website editor when you have access. If access is needed, check your subscription first.", { followLink: true }),
  ]);
  if (pathname === "/track-shipment") return tour("tracking", "track-shipment", "Look up a shipment", [
    point("tracking-code", "Paste the complete tracking number", "Use the code from your sender or shipment email. Avoid extra spaces."),
    point("tracking-search", "Check the shipment", "Click Track shipment to open its current saved status.", { followLink: true }),
  ]);
  if (pathname === "/platform/website-builder") return tour("website-editor", "premium-templates", "Edit your website", [
    { title: "Enter your website name", body: "Use your own site name, then fill in the other content and branding fields.", targets: ["#site-name"] },
    point("website-save", "Save when ready", "Review your edits and use Save yourself. The tour does not overwrite your work."),
  ]);
  if (pathname === "/dashboard/affiliate") return tour("affiliate", "affiliate", "Find your referral controls", [
    { title: "Get your referral link", body: "Join the program if needed, then use Copy link to copy your own referral URL.", targets: [anchor("affiliate-join"), anchor("affiliate-copy")] },
    point("affiliate-commissions", "Review commissions", "Check recorded commissions and their statuses here. Review eligibility before requesting a payout."),
  ]);
  if (pathname === "/dashboard/support" || pathname === "/dashboard/support-tickets") return tour("support-ticket", "support", "Explain a problem to support", [
    { title: "Describe the issue briefly", body: "Enter a short subject, then describe the service, action and error. Keep passwords and payment security details private.", targets: ["#subject"] },
    { title: "Submit your ticket when ready", body: "Use this button yourself after reviewing the message. The tour never contacts support on your behalf.", targets: ["main form button[type=submit]"] },
  ]);
  if (pathname.startsWith("/dashboard/") || pathname.startsWith("/track-shipment/")) return tour("account-page", guideForPath(pathname)?.id ?? "profile", "Use this account page", [
    { title: "Review this page’s information", body: "Read the account details or status shown here. Use the full guide for this area if you need help with the next action.", targets: ["main h1"] },
  ]);
  if (pathname === "/help") return tour("help-center", "getting-started", "Find the instructions you need", [
    { title: "Search by task or service", body: "Type what you want to do. Search checks both guide titles and their instructions.", targets: ['input[aria-label="Search step-by-step guides"]'] },
    { title: "Open a guide", body: "Choose a guide to follow its numbered instructions. Open a tool and use Start pointing tour to highlight its actual controls.", targets: ['main a[href^="/help/"]'], followLink: true },
  ]);
  if (pathname === "/contact") return tour("contact", "support", "Find support options", [
    { title: "Contact the support address", body: "Use this address to contact EazyTool support. Include the service name and a clear description of the issue, never your password.", targets: ['a[href="mailto:support@eazytool.app"]'] },
    { title: "Reopen page instructions", body: "Help opens instructions for the current page. You can also browse the guide center from that menu.", targets: ['header button[aria-label^="Open help:"]'] },
  ]);
  return undefined;
}
