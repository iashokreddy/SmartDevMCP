import { AuthContext, UserRole, Permission, MCPConfig, Logger } from '../types';

const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  admin: ['*'],
  developer: [
    'filesystem:read', 'filesystem:write',
    'terminal:execute',
    'database:read', 'database:write',
    'docker:manage',
    'github:read', 'github:write',
    'deploy:execute',
  ],
  viewer: ['filesystem:read', 'database:read', 'github:read'],
  ci: ['filesystem:read', 'terminal:execute', 'docker:manage', 'deploy:execute'],
};

export class AuthManager {
  private config: MCPConfig;
  private logger: Logger;

  constructor(config: MCPConfig, logger: Logger) {
    this.config = config;
    this.logger = logger;
  }

  authenticate(token?: string): AuthContext {
    if (!this.config.authEnabled) {
      // Auth disabled → grant admin access
      return { userId: 'local', role: 'admin', permissions: ['*'] };
    }

    if (!token) {
      throw new Error('Authentication required');
    }

    // Simple token validation (can be extended with JWT later)
    if (token !== this.config.authSecret) {
      throw new Error('Invalid authentication token');
    }

    return {
      userId: 'authenticated-user',
      role: 'developer',
      permissions: ROLE_PERMISSIONS.developer,
    };
  }

  authorize(context: AuthContext, requiredPermissions: Permission[]): boolean {
    if (context.permissions.includes('*')) return true;

    for (const perm of requiredPermissions) {
      if (!context.permissions.includes(perm)) {
        this.logger.warn('Permission denied', {
          userId: context.userId,
          required: perm,
          role: context.role,
        });
        return false;
      }
    }
    return true;
  }

  getPermissionsForRole(role: UserRole): Permission[] {
    return ROLE_PERMISSIONS[role] || [];
  }
}
