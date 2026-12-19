import QRCode from "qrcode";

/**
 * Thai PromptPay "Tag 30/29" QR payload (EMVCo merchant-presented, Bank of Thailand spec).
 * With an amount the payer's bank app opens with the exact figure filled in, so the slip
 * matches the top-up and the automatic slip check can pass.
 */

function crc16(s: string): string {
  let crc = 0xffff;
  for (let i = 0; i < s.length; i++) {
    crc ^= s.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

const tlv = (id: string, value: string) => `${id}${String(value.length).padStart(2, "0")}${value}`;

/** Phone (10 digits, 0XXXXXXXXX), national/tax ID (13 digits) or e-wallet (15 digits). null if not a PromptPay ID. */
export function promptPayTarget(id: string): string | null {
  const d = id.replace(/\D/g, "");
  if (/^0\d{9}$/.test(d)) return tlv("01", `0066${d.slice(1)}`.padStart(13, "0"));
  if (/^\d{13}$/.test(d)) return tlv("02", d);
  if (/^\d{15}$/.test(d)) return tlv("03", d);
  return null;
}

export function promptPayPayload(id: string, amount?: number): string | null {
  const target = promptPayTarget(id);
  if (!target) return null;
  let p =
    tlv("00", "01") +
    tlv("01", amount ? "12" : "11") +
    tlv("29", tlv("00", "A000000677010111") + target) +
    tlv("58", "TH") +
    tlv("53", "764");
  if (amount && amount > 0) p += tlv("54", amount.toFixed(2));
  p += "6304";
  return p + crc16(p);
}

/** SVG markup of the QR, or null when the configured PromptPay ID is still a placeholder. */
export async function promptPaySvg(id: string, amount?: number): Promise<string | null> {
  const payload = promptPayPayload(id, amount);
  if (!payload) return null;
  return QRCode.toString(payload, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
}
