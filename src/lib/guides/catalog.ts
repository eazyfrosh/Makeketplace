export interface GuideStep {
  title: string;
  body: string;
  action?: { label: string; href: string };
}
export interface WebsiteGuide {
  id: string;
  title: string;
  description: string;
  category: "Start here" | "Services" | "Your account";
  routes: string[];
  serviceSlug?: string;
  steps: GuideStep[];
}
const step = (title: string, body: string, label?: string, href?: string): GuideStep => ({ title, body, ...(label && href ? { action: { label, href } } : {}) });

export const websiteGuides: WebsiteGuide[] = [
  {
    id: "getting-started", title: "Get started with EazyTool", category: "Start here", routes: ["/", "/services", "/dashboard", "/wishlist", "/deals"],
    description: "Find a tool, understand access, and return to your saved work.",
    steps: [
      step("Create your account or log in", "Use Get started to register with your name, email and password. Already registered? Choose Log in. Keep your password private.", "Open account sign-up", "/auth/signup"),
      step("Find a tool", "Open Services. Search by the task you want to do or use the category filters. Choose Learn more to see a service’s features and its guide.", "Find a tool", "/services"),
      step("Check your access", "Pricing lists the available subscription periods. If you already have active access, look for Already subscribed and Open service. Domains are purchased separately; SMS Flashing is coming soon.", "View pricing and access", "/pricing"),
      step("Open your workspace", "Your dashboard brings your tools and account links together. Choose a service, follow its guide, and use the preview before saving, downloading or sending.", "Go to dashboard", "/dashboard"),
      step("Return to your work or get help", "Reopen the service to find its saved items or history. Use Help in the header for the current page’s instructions, or the Help tab on your phone for all guides.", "Browse every guide", "/help"),
    ],
  },
  {
    id: "subscription", title: "Subscribe and open your tools", category: "Your account", routes: ["/pricing", "/subscription", "/checkout", "/dashboard/billing"],
    description: "Choose a period, complete secure payment, and confirm your access.",
    steps: [
      step("Check whether you already have access", "Log in and open Pricing. Already subscribed means your access is active: choose Go to dashboard instead of paying again.", "Check my subscription", "/pricing"),
      step("Choose an access period", "If you are not subscribed, review Monthly, 6 months and Yearly, including the total price and included services. Choose the period you want. You will be asked to log in before payment."),
      step("Complete secure checkout", "Use the payment methods offered on Paystack. Check the amount and reference before completing payment. Never share your card details, password or payment security code with support."),
      step("Wait for payment confirmation", "Return to EazyTool after payment so it can verify the transaction. A pending bank transfer must be confirmed before access is activated. If you have already paid, check billing before making another payment.", "View billing", "/dashboard/billing"),
      step("Open an included service", "Go to Services and choose Open service, or use your dashboard. Access lasts for your paid period; these plans do not renew automatically.", "Open services", "/services"),
    ],
  },
  {
    id: "wallet", title: "Add and use wallet funds", category: "Your account", routes: ["/wallet"],
    description: "Fund eligible pay-as-you-go purchases and check transaction status.",
    steps: [
      step("Open your wallet", "Log in, open Wallet and check Available to use. This wallet is separate from the Banking Platform’s simulated balances.", "Open wallet", "/wallet"),
      step("Choose Add funds", "Enter the amount in Nigerian naira within the displayed limits, then choose Continue to secure payment."),
      step("Complete payment and return", "Complete the Paystack checkout and return to EazyTool. The available balance updates after payment verification, not just after submitting a transfer."),
      step("Check your transaction history", "Choose View transactions and open the relevant entry to see its status and reference. If a paid deposit is missing, give support the reference; check the status before paying again.", "View wallet transactions", "/wallet/transactions"),
      step("Use funds at eligible checkout", "For example, select Pay with wallet when buying an available domain. Review the total and confirm the purchase only when you are ready.", "Search domains", "/domains"),
    ],
  },
  {
    id: "domains", title: "Buy and manage a domain", category: "Your account", routes: ["/domains", "/dashboard/domains"],
    description: "Search first, choose a domain, then add its owner’s details.",
    steps: [
      step("Search for a name", "Enter the domain name you want and search. Review each extension’s availability, registration total and renewal price. An unavailable extension cannot be purchased.", "Search domains", "/domains"),
      step("Choose the domain and payment method", "Select an available domain, then choose Pay with wallet or secure payment. Domain registration is separate from your subscription."),
      step("Enter the domain owner’s contact details", "Fill in every required owner contact field accurately and accept the registration terms. Review the domain spelling and total before confirming."),
      step("Confirm payment and registration", "Complete checkout and wait for EazyTool to confirm registration. A pending order is still being checked: review its status or contact support before trying to purchase it again."),
      step("Manage your domain", "Open My Domains and select the domain to review its registration, expiry and available setup options. Email Flashing uses EazyTool’s shared sender and does not require your own domain.", "View my domains", "/dashboard/domains"),
    ],
  },
  {
    id: "premium-templates", serviceSlug: "premium-templates", title: "Build a website", category: "Services", routes: ["/services/premium-templates", "/platform/premium-templates", "/platform/website-builder"],
    description: "Choose a website design, personalize it, and open your owner tools.",
    steps: [
      step("Choose a template", "Open Website Builder and browse the template catalog. Compare the designs and choose the one that fits your project.", "Open Website Builder", "/services/premium-templates#templates"),
      step("Open the editor", "On your chosen template, select Editor. Log in and check your subscription if access is requested. This opens your own workspace for that template."),
      step("Add your branding and content", "Replace the example name, logo, colors, text and images using the editor’s available fields. Save your changes. The options vary by template."),
      step("Check your website preview", "Select My Website to inspect your result. Switch between desktop, tablet and mobile views where available, and check your links and page content."),
      step("Manage your website", "Use Generate / Open Admin to reach that template’s owner controls. Use Buy and Connect domain in the editor if you want a custom address, and follow the connection instructions shown there."),
    ],
  },
  {
    id: "banking-platform", serviceSlug: "banking-platform", title: "Use the Banking Platform", category: "Services", routes: ["/services/banking-platform", "/platform/banking-platform"],
    description: "Manage demo banking accounts, transactions and receipt previews.",
    steps: [
      step("Open your banking workspace", "Choose Banking Platform from Services or your dashboard. Use its account selector or account sign-in flow to open the banking account you want to manage.", "Open Banking Platform", "/platform/banking-platform"),
      step("Create or choose a banking account", "Open Admin Setting to reach Account settings. Use the account controls to create another account or select an existing one. New accounts start with a zero demo balance and no transactions.", "Open banking settings", "/platform/banking-platform/settings"),
      step("Keep banking login details safe", "The banking page has a login-details panel with reveal and copy controls. These details belong to the selected banking account; keep them private."),
      step("Manage demo activity", "Use the available demo-fund and transfer controls for simulations. Banking balances and receipts are demonstrations, not real deposits, payments or proof that money moved."),
      step("Review or edit a receipt", "Open Transactions and choose Refresh transactions to check for NovaBank transfers. Select a transaction and use Edit where available to adjust its details, date, time, fee or note, then save.", "View banking transactions", "/platform/banking-platform/transactions"),
      step("Open NovaBank and check the result", "Choose Open Novabank Dashboard on the banking page. Open the relevant receipt to preview or download its PDF, and log out of the banking platform when finished.", "Return to banking", "/platform/banking-platform"),
    ],
  },
  {
    id: "banking-dashboards", serviceSlug: "banking-dashboards", title: "Explore Banking Dashboards", category: "Services",
    routes: ["/services/banking-dashboards", "/platform/banking-dashboards"],
    description: "Preview dashboard designs and save your favorite layouts with fictional data.",
    steps: [
      step("Open the collection", "Choose Banking Dashboards in Services, then select Open service to see the designs.", "Open Banking Dashboards", "/platform/banking-dashboards"),
      step("Select a template", "Use the search field to narrow the collection, then open a preview that fits your project."),
      step("Try a design", "Select an editable field to change its sample value. Use fictional details and never enter real credentials."),
      step("Save your work", "Use the heart to favorite a template or save a configuration. Return in this browser to find it again."),
    ],
  },
  {
    id: "airline-booking-platform", serviceSlug: "airline-booking-platform", title: "Create a sample flight itinerary", category: "Services", routes: ["/services/airline-booking-platform", "/platform/airline-booking-platform"],
    description: "Choose a route, add demo passenger details and preview the itinerary.",
    steps: [
      step("Enter a route and travel dates", "Open Flight Itinerary Booking. Choose the departure and arrival airports, trip type, dates, passengers and cabin, then search.", "Open itinerary search", "/platform/airline-booking-platform"),
      step("Choose a flight option", "Review the displayed options and choose the itinerary you want to use. This service creates sample itineraries; it does not issue an airline ticket or reserve a real seat."),
      step("Add passenger details", "Complete the required passenger fields with fictional demo details. Review each passenger before continuing through the available extras and review steps."),
      step("Adjust the itinerary", "On your saved itinerary, use the date/time editing controls to adjust the schedule, amount and route wording such as Non-Stop, 1 stop or Layover. Save your edits before exporting."),
      step("Preview, download or email", "Review the itinerary preview and preserve its sample labels. Use Download PDF, or the email controls if sending is configured and the recipient has agreed to receive it."),
      step("Find it again", "Open View my trips to return to saved itineraries and select the one you want to manage.", "View my trips", "/platform/airline-booking-platform/trips"),
    ],
  },
  {
    id: "logistics-platform", serviceSlug: "logistics-platform", title: "Create and update shipment tracking", category: "Services", routes: ["/services/logistics-platform", "/platform/logistics-platform"],
    description: "Create a tracking code, add updates and email current tracking details.",
    steps: [
      step("Create a shipment", "Open Tracking Page and select the option to create a shipment.", "Create a shipment", "/platform/logistics-platform/shipments/new"),
      step("Fill in shipment details", "Choose the carrier and service, add sender and receiver details, route, package details and estimated delivery. Add a package content image if needed, then review and save."),
      step("Open the saved shipment", "Return to Shipments and select the saved entry. Copy its tracking number and review the shipment details and route overview.", "View my shipments", "/platform/logistics-platform"),
      step("Add a tracking event", "On the shipment page, choose the event status, location and description. Review the description template and edit it to match the actual update before saving."),
      step("Share or email current details", "Share the tracking code with the recipient. To email details, review the recipient, selected update and message, confirm permission, and choose Send. Check the email request status before sending again."),
      step("Check the public tracking result", "Open Track a shipment and enter the code to inspect the latest update. The tracking email’s View Live Tracking link opens TrackNova for that shipment.", "Track a shipment", "/track-shipment"),
    ],
  },
  {
    id: "email-designer", serviceSlug: "email-designer", title: "Design and send an email", category: "Services", routes: ["/services/email-designer", "/platform/email-designer", "/platform/email-flash"],
    description: "Choose a design, preview your message and send from the shared sender.",
    steps: [
      step("Choose an email template", "Open Email Flashing and select Announcement, Order update, Banking, Customer support or Processing notice. You can also reopen a saved design.", "Open Email Flashing", "/platform/email-designer"),
      step("Write and style your message", "Enter your design and brand names, subject, heading and message. Upload a logo if needed, and adjust colors, panels, warning text and button links."),
      step("Check the live preview", "Review the complete email in desktop and mobile views. On your phone, use Edit details, Preview and Send & history to switch workspaces. Keep any unverified-status or demo labels."),
      step("Save and send yourself a test", "Select Save design, then Send test to my email. Email Flashing uses EazyTool’s shared sender; you do not need to buy a domain. Sending must first be configured by EazyTool."),
      step("Send to an agreed recipient", "Review the test, enter the recipient’s address, confirm their consent, and choose Send email. If delivery is not configured, keep your saved design and contact support."),
      step("Check delivery history", "Open Sent-email history for the message’s status. Accepted or sent does not guarantee inbox delivery; review failures or bounce messages before retrying."),
    ],
  },
  {
    id: "receipt-generator", serviceSlug: "receipt-generator", title: "Create a demo receipt", category: "Services", routes: ["/services/receipt-generator", "/platform/ai-automation"],
    description: "Select a receipt style, edit sample details and export your preview.",
    steps: [
      step("Choose a receipt style", "Open Receipt Generator and choose a template for the demo you want to make.", "Open Receipt Generator", "/platform/ai-automation"),
      step("Enter sample details", "Fill in the available sender, recipient, amount, currency, date and reference fields for your selected template. Use fictional details for demonstrations."),
      step("Customize the appearance", "Use the template’s available branding and layout options. Different templates have different fields, so check the live preview as you edit."),
      step("Review the full receipt", "Check spelling, numbers and formatting. Preserve demo or sample labels. A generated receipt is not proof of a real payment."),
      step("Download the result", "Choose the download or export format available for that template, then open the downloaded file to check it before using it in a demo."),
    ],
  },
  {
    id: "qr-code-generator", serviceSlug: "qr-code-generator", title: "Create a QR code", category: "Services", routes: ["/services/qr-code-generator", "/platform/qr-code-generator"],
    description: "Choose the content, style your code and test it before sharing.",
    steps: [
      step("Choose the QR content type", "Open QR Code Generator and choose Website, Text, Email, Phone, SMS, Wi-Fi or Contact according to what the code should open.", "Open QR Code Generator", "/platform/qr-code-generator"),
      step("Fill in the required fields", "Enter the link or other content for that type. Check website spelling and contact details. Only include information you are comfortable sharing with anyone who scans the code."),
      step("Customize and preview", "Use the available color and design controls, keeping enough contrast for a camera to read the code. Inspect the preview."),
      step("Download your code", "Choose an available download format and save the image. Do not crop away the clear border around the code."),
      step("Test the downloaded image", "Scan it with a phone and check the destination or saved content before publishing or printing it."),
    ],
  },
  {
    id: "support-website-templates", serviceSlug: "support-website-templates", title: "Build a support website", category: "Services", routes: ["/services/support-website-templates", "/support-templates", "/dashboard/support-websites"],
    description: "Choose a help-center design, edit its content and preview your website.",
    steps: [
      step("Browse the support templates", "Choose a support website design and review its preview. Log in and check your access when you are ready to customize it.", "Browse support templates", "/support-templates"),
      step("Open your editor", "Use the template’s customization or editor option to create your own support website workspace."),
      step("Add your own support information", "Replace example branding, contact details, headings, help content and links using the fields provided. Use your own business information."),
      step("Save and preview", "Save your changes and open the preview. Check the help categories, contact links and phone layout before using the website."),
      step("Manage your support websites", "Return to your Support websites dashboard to reopen your work and use the publishing or domain options available for that website.", "View my support websites", "/dashboard/support-websites"),
    ],
  },
  {
    id: "sms-messaging", serviceSlug: "sms-messaging", title: "SMS Flashing availability", category: "Services", routes: ["/services/sms-messaging", "/sms"],
    description: "Understand the Coming soon status and find available tools.",
    steps: [
      step("Check the service status", "SMS Flashing is marked Coming soon. Sending and purchase controls for this service are not currently available.", "View SMS Flashing", "/services/sms-messaging"),
      step("Choose an available tool", "Open Services to find tools you can use now, or contact support for availability questions.", "Browse available services", "/services"),
    ],
  },
  {
    id: "profile", title: "Manage your account and password", category: "Your account", routes: ["/auth", "/dashboard/profile"],
    description: "Sign in, update your profile and recover a forgotten password.",
    steps: [
      step("Log in with your EazyTool account", "Use the email address and password from your EazyTool registration. Your main EazyTool login is separate from any demo banking accounts you create.", "Log in", "/auth/login"),
      step("Recover a forgotten password", "On the login page, choose Forgot password and enter your account email. Open the recovery email and follow the reset link. Check your spam folder if necessary.", "Reset my password", "/auth/forgot-password"),
      step("Review your profile", "Open Account settings from the account menu to review your name and email. Contact support if your account information needs correcting.", "Open account settings", "/dashboard/profile"),
      step("Log out when finished", "Open the account menu and choose Log out. On your phone, open the menu to find account links and Log out. Keep passwords and recovery links private."),
    ],
  },
  {
    id: "affiliate", title: "Use the affiliate program", category: "Your account", routes: ["/dashboard/affiliate"],
    description: "Find your referral link and review recorded commissions.",
    steps: [
      step("Open the affiliate dashboard", "Log in, choose Affiliate program from your account menu, and use Join the affiliate program if you have not joined yet.", "Open affiliate program", "/dashboard/affiliate"),
      step("Copy your referral link", "Use the copy-link control to copy the referral URL shown for your account. Share it with people who may find EazyTool useful."),
      step("Review recorded activity", "Return to the affiliate dashboard to review referrals and commission statuses. A referral click alone is not a confirmed commission."),
      step("Check payout eligibility", "Review the displayed balance and payout requirements before using the payout-request controls. Contact support if you need help understanding a recorded commission."),
    ],
  },
  {
    id: "support", title: "Get help with a problem", category: "Your account", routes: ["/contact", "/dashboard/support", "/dashboard/support-tickets"],
    description: "Find instructions, open support and describe the issue clearly.",
    steps: [
      step("Find the relevant guide", "Choose Help in the header to read instructions for your current page. Search the guide center if you are not sure where to start.", "Search all guides", "/help"),
      step("Use live chat or support tickets", "Open the Help chat button for the available live-chat and Telegram options, or open Support tickets from your account.", "Open support tickets", "/dashboard/support"),
      step("Describe what happened", "Tell support the service, the action you tried, and the exact error. For payment issues, include the transaction reference and your account email, not card details or passwords."),
      step("Check for a response", "Return to the conversation or support ticket to read replies and provide any requested details. Keep recovery codes, passwords and API keys private."),
    ],
  },
  {
    id: "track-shipment", title: "Look up a shipment", category: "Start here", routes: ["/track-shipment"],
    description: "Use a tracking number to view the latest saved shipment details.",
    steps: [
      step("Get the tracking number", "Copy the code supplied by the shipment sender or shown in your shipment email. Use the complete code, without extra spaces."),
      step("Enter the code", "Open Track a shipment, enter the tracking number and submit the lookup.", "Open shipment tracking", "/track-shipment"),
      step("Review the latest update", "Check the current status, route, location and event times. If the code is not found, confirm it with the sender rather than creating a new shipment."),
      step("Request current details by email", "Where the tracking page offers an email option, use the shipment recipient’s matching email and confirm the request. If details do not match, contact the sender for help."),
    ],
  },
];

export function getWebsiteGuide(id: string) { return websiteGuides.find(guide => guide.id === id); }
export function guideForPath(pathname: string): WebsiteGuide | undefined {
  // Do not add onboarding UI to owner-only admin or shared/exported documents.
  if (/^\/(admin|api|access|s|v|verify-boarding-pass|verify-flight)(\/|$)/.test(pathname) || pathname.startsWith("/help")) return undefined;
  let best: WebsiteGuide | undefined;
  let length = -1;
  for (const guide of websiteGuides) for (const route of guide.routes) {
    if ((pathname === route || route !== "/" && pathname.startsWith(`${route}/`)) && route.length > length) { best = guide; length = route.length; }
  }
  return best;
}

export function searchWebsiteGuides(query: string) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return websiteGuides.filter(guide => words.every(word => [guide.title, guide.description, guide.category, ...guide.steps.map(step => `${step.title} ${step.body}`)].join(" ").toLowerCase().includes(word)));
}
