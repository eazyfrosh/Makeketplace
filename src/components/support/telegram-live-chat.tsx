import { SupportChat } from "./support-chat";

function getTelegramSupportUrl() {
  const configuredUrl = process.env.TELEGRAM_SUPPORT_URL?.trim();

  if (!configuredUrl) {
    return "https://t.me/eazytool";
  }

  try {
    const url = new URL(configuredUrl);
    const hostname = url.hostname.toLowerCase();
    const isTelegramHost = hostname === "t.me" || hostname === "telegram.me";
    const hasDestination = url.pathname.replaceAll("/", "").length > 0;

    if (url.protocol !== "https:" || !isTelegramHost || !hasDestination) {
      return "https://t.me/eazytool";
    }

    return url.toString();
  } catch {
    return "https://t.me/eazytool";
  }
}

export function TelegramLiveChat() {
  const telegramUrl = getTelegramSupportUrl();
  return <SupportChat telegramUrl={telegramUrl} />;
}
