export const PASSWORD_POLICY_MESSAGE = 'Mật khẩu phải có tối thiểu 8 ký tự, gồm ít nhất một chữ và một số.';

export function isValidPassword(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 8 && value.length <= 4096
    && /\p{L}/u.test(value) && /[0-9]/.test(value);
}
