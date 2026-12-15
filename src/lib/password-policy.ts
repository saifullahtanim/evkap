export function getPasswordRules(password: string) {
  return [
    { label: "At least 6 characters", valid: password.length >= 6 },
  ];
}

export function isPasswordValid(password: string) {
  return getPasswordRules(password).every((rule) => rule.valid);
}
