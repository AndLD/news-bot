/** Asks the admin chat whether a person is one of its members (task 5.3). */
export interface AdminChatMembership {
  /** Whether the person is a member of the admin chat now; rejects when the answer cannot be had, so the caller can refuse without remembering. */
  isMember(userId: number): Promise<boolean>
}
