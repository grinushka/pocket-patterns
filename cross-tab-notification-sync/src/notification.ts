/** Notification shown to the signed-in user. */
export type Notification = Readonly<{

  /** Server ID. */
  id: number;

  /** Short text shown in the list. */
  title: string;

  /** Whether the user has read it. */
  isRead: boolean;
}>;
