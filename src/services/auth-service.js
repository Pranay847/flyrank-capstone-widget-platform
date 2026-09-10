import { ApiError } from "../errors.js";

export class AuthService {
  constructor(tenants) {
    this.tenants = tenants;
  }

  authenticate(header) {
    if (!header || !header.startsWith("Bearer ")) {
      throw new ApiError(401, "authentication_required", "A bearer token is required");
    }
    const token = header.slice(7).trim();
    const tenant = token ? this.tenants.findByToken(token) : null;
    if (!tenant) {
      throw new ApiError(401, "invalid_token", "The bearer token is invalid");
    }
    return tenant;
  }
}

