import {
  GUEST_NAME_PATTERN,
  OFFENSIVE_NAME_ERROR,
  PASSWORD_MIN_LENGTH,
  USERNAME_PATTERN,
  isOffensiveName,
} from "@taxiworld/shared";

export interface CredentialErrors {
  username?: string;
  password?: string;
}

function validateUsername(username: string): string | undefined {
  if (username.length === 0) return "Enter a username.";
  if (username.length < 3) return "Too short: at least 3 characters.";
  if (username.length > 20) return "Too long: 20 characters at most.";
  if (!USERNAME_PATTERN.test(username)) return "Only letters, digits and underscores.";
  if (isOffensiveName(username)) return OFFENSIVE_NAME_ERROR;
  return undefined;
}

function validatePassword(password: string): string | undefined {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Too short: at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  return undefined;
}

export function validateCredentials(username: string, password: string): CredentialErrors {
  const errors: CredentialErrors = {};
  const usernameError = validateUsername(username);
  const passwordError = validatePassword(password);
  if (usernameError) errors.username = usernameError;
  if (passwordError) errors.password = passwordError;
  return errors;
}

export function validateGuestName(name: string): string | undefined {
  if (name.length === 0) return "Pick a name for your cab.";
  if (name.length < 3) return "Too short: at least 3 characters.";
  if (name.length > 16) return "Too long: 16 characters at most.";
  if (!GUEST_NAME_PATTERN.test(name)) return "Only letters, digits and underscores.";
  if (isOffensiveName(name)) return OFFENSIVE_NAME_ERROR;
  return undefined;
}
