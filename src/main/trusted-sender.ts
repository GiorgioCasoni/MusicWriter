/**
 * True if `senderUrl` belongs to the app's own page. Scheme and host are compared one by one:
 * for a custom scheme such as `app:` the URL `origin` is the string "null", so it cannot be used.
 */
export function isTrustedSender(senderUrl: string, trustedUrl: string): boolean {
  if (!URL.canParse(senderUrl)) return false;
  const sender = new URL(senderUrl);
  const trusted = new URL(trustedUrl);
  return sender.protocol === trusted.protocol && sender.host === trusted.host;
}
