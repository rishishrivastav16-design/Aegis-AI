export interface SecretScanResult {
  hasSecrets: boolean;
  count: number;
  labels: string[];
}

const SECRET_RULES: Array<{ label: string; token: string; regex: RegExp }> = [
  {
    label: 'Private Key PEM',
    token: '[REDACTED_PRIVATE_KEY]',
    regex: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |)?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH |DSA |)?PRIVATE KEY-----/g,
  },
  {
    label: 'AWS Access Key',
    token: '[REDACTED_AWS_KEY]',
    regex: /\bAKIA[0-9A-Z]{16}\b/g,
  },
  {
    label: 'Stripe Live Secret',
    token: '[REDACTED_STRIPE_KEY]',
    regex: /\bsk_live_[0-9a-zA-Z]{10,}\b/g,
  },
  {
    label: 'GitHub Token',
    token: '[REDACTED_GITHUB_TOKEN]',
    regex: /\bgh[pousr]_[A-Za-z0-9_]{20,}\b/g,
  },
  {
    label: 'Google API Key',
    token: '[REDACTED_GOOGLE_KEY]',
    regex: /\bAIza[0-9A-Za-z_-]{25,}\b/g,
  },
  {
    label: 'JWT / Bearer Secret',
    token: '[REDACTED_JWT_TOKEN]',
    regex: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
  },
];

export function detectSensitiveSecrets(text: string): SecretScanResult {
  if (!text) return { hasSecrets: false, count: 0, labels: [] };
  const labels: string[] = [];
  let count = 0;

  for (const rule of SECRET_RULES) {
    const matches = text.match(new RegExp(rule.regex.source, rule.regex.flags));
    if (matches && matches.length > 0) {
      labels.push(rule.label);
      count += matches.length;
    }
  }

  return {
    hasSecrets: count > 0,
    count,
    labels,
  };
}

export function redactSensitiveSecrets(text: string): string {
  let sanitized = text;
  for (const rule of SECRET_RULES) {
    sanitized = sanitized.replace(new RegExp(rule.regex.source, rule.regex.flags), rule.token);
  }
  return sanitized;
}
