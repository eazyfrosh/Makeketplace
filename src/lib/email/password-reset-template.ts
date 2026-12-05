import { EAZYTOOL_AUTH_ORIGIN } from "@/lib/auth/password-reset-links";

function escape(value: string) { return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;"); }

export function renderPasswordResetEmail(resetUrl?: string) {
  const changed = !resetUrl;
  const subject = changed ? "Your EazyTool password was changed" : "Reset your EazyTool password";
  const title = changed ? "Your password is updated." : "Let’s get you back in.";
  const description = changed ? "Your EazyTool account password was successfully changed. You can now sign in with your new password." : "We received a request to reset your EazyTool password. Use the button below to choose a new one.";
  const action = changed ? `${EAZYTOOL_AUTH_ORIGIN}/auth/login` : resetUrl!;
  const warning = changed ? "If you didn’t make this change, contact support@eazytool.app immediately and request a new password reset." : "If you didn’t request this, you can ignore this email. Your password hasn’t changed. This link can be used once; if it expires, request a new one.";
  return {
    subject,
    text: `${subject}\n\n${description}\n\n${changed ? "Sign in" : "Reset password"}: ${action}\n\n${warning}\n\nThe EazyTool team\nsupport@eazytool.app`,
    html: `<!doctype html><html lang="en"><body style="margin:0;background:#f1f5fb;font-family:Arial,Helvetica,sans-serif;color:#14213d"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #dce5f2;border-radius:24px;overflow:hidden"><tr><td style="padding:28px 28px 20px;border-bottom:1px solid #e8edf5"><img src="${EAZYTOOL_AUTH_ORIGIN}/eazytools-logo-light.png" width="120" alt="EazyTool" style="display:block;width:120px;height:auto;border:0"/><p style="margin:16px 0 0;color:#1769e0;font-size:11px;font-weight:bold;letter-spacing:1.8px">ACCOUNT SECURITY</p></td></tr><tr><td style="padding:28px"><h1 style="margin:0;font-size:28px;line-height:1.25;color:#102a56">${title}</h1><p style="margin:18px 0 0;font-size:15px;line-height:1.75;color:#536783">${description}</p><p style="margin:26px 0"><a href="${escape(action)}" style="display:inline-block;background:#1769e0;color:#ffffff;padding:15px 24px;border-radius:30px;font-size:14px;font-weight:bold;text-decoration:none">${changed ? "Sign in to EazyTool" : "Reset my password"}</a></p><p style="margin:0;font-size:13px;line-height:1.75;color:#536783">${warning}</p>${changed ? "" : `<p style="margin:20px 0 0;font-size:12px;line-height:1.6;color:#71829a;word-break:break-all">Button not working? Copy this link into your browser:<br/><a href="${escape(action)}" style="color:#1769e0">${escape(action)}</a></p>`}</td></tr><tr><td style="padding:20px 28px;border-top:1px solid #e8edf5;font-size:12px;line-height:1.7;color:#71829a">The EazyTool team<br/>We will never ask you to email us your password.</td></tr></table></td></tr></table></body></html>`,
  };
}
