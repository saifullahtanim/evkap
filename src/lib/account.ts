export type AccountRole = "PASSENGER" | "DRIVER" | "COMMUNITY_ADMIN" | "SUPER_ADMIN";

export type AccountProfile = {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: AccountRole;
  profileExists: boolean;
};
