export const ROLES = {
  ADMIN: 'Admin',
  ENGINEER: 'Engineer',
}

export function hasRole(user, allowedRoles) {
  if (!user) return false
  return allowedRoles.includes(user.role)
}
