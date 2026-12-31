export interface AuthConfig {
  google_client_id: string;
  dev_bypass_enabled: boolean;
  remember_days: number;
}

export interface UserProfile {
  sub: string;
  email: string;
  name: string;
  picture?: string | null;
  remember_me: boolean;
  expires_at: string;
  is_dev_user: boolean;
}

export interface AuthSessionResponse {
  user: UserProfile;
  token: string;
}
