export function passwordRules(value: string) {
  return [
    { label: '8+ characters', met: value.length >= 8 },
    { label: 'Lowercase', met: /[a-z]/.test(value) },
    { label: 'Uppercase', met: /[A-Z]/.test(value) },
    { label: 'Number', met: /[0-9]/.test(value) },
    { label: 'Symbol', met: /[^A-Za-z0-9\s]/.test(value) },
  ];
}
