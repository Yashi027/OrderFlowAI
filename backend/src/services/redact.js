export function redact(text) {
  return String(text)
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[EMAIL_REDACTED]')
    .replace(/\+?\p{Nd}(?:[ \t().-]*\p{Nd}){9,}/gu, '[PHONE_REDACTED]');
}